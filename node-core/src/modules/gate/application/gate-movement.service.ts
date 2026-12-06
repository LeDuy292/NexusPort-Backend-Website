import { getClient } from '../../../infrastructure/database/db';
import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors/app-error';
import { z } from 'zod';
import { RabbitMQClient } from '../../../infrastructure/clients/rabbitmq';
import { logger } from '../../../shared/utils/logger';
import { randomUUID } from 'crypto';

export class GateMovementService {
  async completeOut(actorId: string, input: unknown): Promise<{id: string}> {
    const parsed=z.object({bookingId:z.string().uuid(),gateId:z.string().uuid()}).strict().safeParse(input);
    if(!parsed.success) throw new ValidationError('Cần chọn đúng booking và cổng ra.');
    const {bookingId,gateId}=parsed.data;
    const client=await getClient();
    try {
      await client.query('BEGIN');
      const booking=(await client.query(`SELECT id,status::text,booking_type::text,driver_id FROM bookings WHERE id=$1 FOR UPDATE`,[bookingId])).rows[0];
      if(!booking) throw new NotFoundError('Booking',bookingId);
      const previous=(await client.query(`SELECT id FROM gate_transactions WHERE booking_id=$1 AND gate_type='gate_out' AND status='completed' LIMIT 1`,[bookingId])).rows[0];
      if(previous){await client.query('COMMIT');return previous;}
      const gate=(await client.query(`SELECT id FROM gates WHERE id=$1 AND code IN ('GATE-02','GATE-03') AND is_active`,[gateId])).rows[0];
      if(!gate) throw new ValidationError('Cổng ra không hợp lệ hoặc đã ngừng hoạt động.');
      if(!['checked_in','completed'].includes(booking.status)) throw new ConflictError('Xe chưa vào cổng hoặc booking không còn ở trạng thái giao nhận.');
      const entered=(await client.query(`SELECT id FROM gate_transactions WHERE booking_id=$1 AND gate_type='gate_in' AND status='completed' LIMIT 1`,[bookingId])).rows[0];
      if(!entered) throw new ConflictError('Chưa có xác nhận xe đã vào cổng.');
      const links=(await client.query(`SELECT count(*)::int AS total,
        count(*) FILTER(WHERE yard_booking_direction(bc.booking_id,bc.container_id)='pickup')::int AS pickups,
        count(*) FILTER(WHERE yard_booking_direction(bc.booking_id,bc.container_id)='pickup' AND v.visit_status='active')::int AS active
        FROM booking_containers bc
        LEFT JOIN container_visits v ON v.id=bc.container_visit_id WHERE bc.booking_id=$1`,[bookingId])).rows[0];
      if(!links.total) throw new ConflictError('Booking chưa có container để ra cổng.');
      if(links.active!==links.pickups) throw new ConflictError('Pickup chưa có đủ lượt bãi đang hoạt động.');
      // Tài xế không còn xác nhận tình trạng container: điều kiện ra cổng là bãi đã hoàn tất mọi thao tác của booking.
      const yardPending=(await client.query(`SELECT count(*)::int AS pending FROM yard_tasks y WHERE y.booking_id=$1 AND y."IsDeleted"=false
        AND lower(y."Status") NOT IN ('completed','cancelled','canceled')`,[bookingId])).rows[0];
      if((yardPending?.pending ?? 0)>0) throw new ConflictError('Bãi chưa hoàn tất giao nhận container của booking này.');
      const record=(await client.query(`INSERT INTO gate_transactions(id,booking_id,gate_id,driver_id,truck_id,checked_by,gate_type,status,plate_number_detected,checked_at,completed_at)
        SELECT gen_random_uuid(),b.id,$2,b.driver_id,b.truck_id,(SELECT id FROM users WHERE id=$3),'gate_out','completed',b.vehicle_plate,now(),now()
        FROM bookings b WHERE b.id=$1 RETURNING id`,[bookingId,gateId,actorId])).rows[0];
      if(links.pickups>0) {
        const released=await client.query(`UPDATE container_positions p SET is_current=false,removed_at=now()
          FROM booking_containers bc WHERE bc.booking_id=$1 AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup' AND p.container_id=bc.container_id AND p.is_current=true RETURNING p.slot_id`,[bookingId]);
        const reservations=await client.query(`UPDATE yard_slot_reservations r SET reserved_to=now() FROM booking_containers bc
          WHERE bc.booking_id=$1 AND yard_booking_direction(bc.booking_id,bc.container_id)='pickup' AND r.container_id=bc.container_id AND r.reserved_to IS NULL RETURNING r.slot_id`,[bookingId]);
        const slotIds=[...new Set([...released.rows,...reservations.rows].map(x=>x.slot_id))];
        if(slotIds.length) await client.query(`UPDATE yard_slots ys SET status='empty' WHERE ys.id=ANY($1::uuid[]) AND ys.status IN ('occupied','reserved')
          AND NOT EXISTS(SELECT 1 FROM container_positions cp WHERE cp.slot_id=ys.id AND cp.is_current=true)
          AND NOT EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=ys.id AND r.reserved_to IS NULL)`,[slotIds]);
      }
      // Xe ra cổng thì booking tự hoàn tất: ghi nhận container đã giao nhận và cập nhật trạng thái container như bước xác nhận trước đây.
      await client.query(`INSERT INTO container_confirmation_audits(id,booking_id,container_id,driver_id,condition,notes,container_status_after,confirmed_at,created_at)
        SELECT gen_random_uuid(),bc.booking_id,bc.container_id,b.driver_id,'OK','Tự động xác nhận khi xe ra cổng',
               CASE WHEN b.booking_type::text='dropoff' THEN 'in_yard' ELSE 'moving' END,now(),now()
          FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
         WHERE bc.booking_id=$1 AND b.driver_id IS NOT NULL
        ON CONFLICT(booking_id,container_id) DO NOTHING`,[bookingId]);
      await client.query(`UPDATE containers c SET status=(CASE WHEN b.booking_type::text='dropoff' THEN 'in_yard' ELSE 'moving' END)::container_status,updated_at=now()
          FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
         WHERE bc.booking_id=$1 AND c.id=bc.container_id`,[bookingId]);
      await client.query(`UPDATE bookings SET status='completed' WHERE id=$1 AND status::text='checked_in'`,[bookingId]);
      await client.query('COMMIT');
      void RabbitMQClient.getInstance().publish('dispatcher.status.updated', {
          eventId: randomUUID(), domain: 'gate-out', entityId: record.id, status: 'completed',
          occurredAt: new Date().toISOString(), bookingId, driverId: booking.driver_id,
      }).catch(error => logger.warn('[Gate Out] Passage committed; realtime update unavailable.', error));
      return record;
    } catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
}
