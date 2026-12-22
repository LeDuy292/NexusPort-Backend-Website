import { Router, Request } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { z } from 'zod';
import { query } from '../../infrastructure/database/db';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../../shared/errors/app-error';
import { sendSuccess } from '../../shared/utils/response';

const staff = ['Dispatcher','Administrator','Admin','Yard Operator','Gate Officer'];
const carriers = ['Transport Company','Carrier Staff','Carrier'];
type AuthorizedRequest = Request & { departureUser?: {id:string;role:string} };
export function createDepartureOutcomesRouter(execute = query) {
  const router=Router();
  router.use(async(req:AuthorizedRequest,_res,next)=>{
    try {
      const token=req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
      if(!token || !process.env.JWT_SECRET) throw new UnauthorizedError();
      let claims:JwtPayload;
      try { claims=jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256']}) as JwtPayload; }
      catch { throw new UnauthorizedError(); }
      const id=z.string().uuid().safeParse(claims.sub||claims.id);
      if(!id.success)throw new UnauthorizedError();
      const user=(await execute('SELECT id,role FROM users WHERE id=$1 AND is_active=true',[id.data])).rows[0];
      if(!user)throw new UnauthorizedError();
      if(![...staff,...carriers,'Shipping Line'].includes(user.role))throw new ForbiddenError();
      req.departureUser=user;next();
    }catch(error){next(error)}
  });
  const read=async(req:AuthorizedRequest,id?:string)=>{
    const actor=req.departureUser!;
    const arrival = String(req.query.arrival ?? 'all');
    if (!['arrived','not-arrived','all'].includes(arrival)) throw new ValidationError('Bộ lọc vào cảng không hợp lệ.');
    const container=req.query.exportContainerId ? z.string().uuid().safeParse(req.query.exportContainerId) : null;
    if(container && !container.success)throw new ValidationError('Mã container xuất không hợp lệ.');
    if(id && !z.string().uuid().safeParse(id).success)throw new ValidationError('Mã đối soát không hợp lệ.');
    const rows=(await execute(`SELECT o.id,o.export_container_id AS "exportContainerId",o.export_booking_id AS "exportBookingId",
      o.container_no AS "containerNumber",o.outcome,o.reason,o.recorded_at AS "recordedAt",o.yard_location AS "recordedYardLocation",
      o.fee_policy AS "feePolicy",b.booking_no AS "bookingNumber",v.vessel_name AS "vesselName",v.voyage_number AS "voyageNumber",
      v.departed_at AS "departedAt",c.status::text AS "physicalStatus",
      o.recorded_at + interval '3 days' AS "decisionDeadline",
      CASE WHEN o.outcome='RETAINED_AT_PORT' THEN export_rollover_payer(o.export_container_id) END AS "payerPreview",
      CASE WHEN o.outcome='RETAINED_AT_PORT' THEN export_rollover_in_yard(o.container_id,o.visit_ids) ELSE false END AS "inYard",
      (SELECT jsonb_build_object('id',r.id,'decision',r.decision,'status',r.status,'payer',r.payer,'payerCauses',r.payer_causes,
          'note',r.note,'requestedAt',r.requested_at,'decidedAt',r.decided_at,'decisionNote',r.decision_note,
          'requestedBy',(SELECT jsonb_build_object('name',COALESCE(NULLIF(u.full_name,''),u.username),'username',u.username,'role',u.role) FROM users u WHERE u.id=r.requested_by),
          'decidedBy',(SELECT jsonb_build_object('name',COALESCE(NULLIF(u.full_name,''),u.username),'username',u.username,'role',u.role) FROM users u WHERE u.id=r.decided_by),
          'toVoyage',CASE WHEN tv.id IS NOT NULL THEN jsonb_build_object('id',tv.id,'vesselName',tv.vessel_name,'voyageNumber',tv.voyage_number,'etd',tv.etd,'cyCutoff',tv.cy_cutoff) END,
          'newBookingNo',nb.booking_no,'storageDays',r.storage_days,'storageFee',r.storage_fee_vnd,'storageChargeCode',r.storage_charge_code,
          'storageChargeStatus',(SELECT ch.status FROM yard_shifting_charges ch WHERE ch.code=r.storage_charge_code),
          'storageCharges',(SELECT jsonb_build_object('total',COALESCE(sum(ch.amount),0),'unpaid',COALESCE(sum(ch.amount) FILTER(WHERE ch.status='UNPAID'),0),
              'count',count(*),'unpaidCodes',COALESCE(jsonb_agg(ch.code) FILTER(WHERE ch.status='UNPAID'),'[]'::jsonb))
            FROM yard_shifting_charges ch WHERE ch.source_key LIKE 'ROLLOVER:'||r.id::text||'%'),
          'takeBack',(SELECT jsonb_build_object('deadline',tb.pickup_deadline,'overdue',tb.completed_at IS NULL AND tb.pickup_deadline<now(),
              'completedAt',tb.completed_at,'chargedDays',tb.charged_days,'ratePerDay',tb.rate_per_day,'feeStartAt',tb.fee_start_at,
              'booking',CASE WHEN gb.id IS NOT NULL THEN jsonb_build_object('id',gb.id,'code',gb.booking_code,'status',gb.status::text,
                'appointmentStart',gb.appointment_start,'appointmentEnd',gb.appointment_end,'driverId',gb.driver_id,'truckId',gb.truck_id,
                'driverName',COALESCE(dr.full_name,gb.driver_name),'plate',COALESCE(tk.plate_number,gb.vehicle_plate),
                'gatedIn',EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=gb.id AND g.gate_type='gate_in' AND g.status='completed')) END)
            FROM export_takeback_pickups tb LEFT JOIN bookings gb ON gb.id=tb.gate_booking_id
            LEFT JOIN drivers dr ON dr.id=gb.driver_id LEFT JOIN trucks tk ON tk.id=gb.truck_id WHERE tb.request_id=r.id))
        FROM export_rollover_requests r LEFT JOIN export_voyages tv ON tv.id=r.to_voyage_id LEFT JOIN export_bookings nb ON nb.id=r.new_export_booking_id
        WHERE r.outcome_id=o.id ORDER BY r.requested_at DESC LIMIT 1) AS rollover,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object('decision',r.decision,'status',r.status,'requestedAt',r.requested_at,'decidedAt',r.decided_at,'decisionNote',r.decision_note,
          'requestedBy',(SELECT COALESCE(NULLIF(u.full_name,''),u.username) FROM users u WHERE u.id=r.requested_by),
          'decidedBy',(SELECT COALESCE(NULLIF(u.full_name,''),u.username) FROM users u WHERE u.id=r.decided_by)) ORDER BY r.requested_at DESC),'[]'::jsonb)
        FROM export_rollover_requests r WHERE r.outcome_id=o.id) AS "rolloverHistory",
      (SELECT concat_ws('.',bl.code,lpad(s.bay::text,2,'0'),lpad(s.row_no::text,2,'0'),s.tier)
        FROM container_positions p JOIN yard_slots s ON s.id=p.slot_id JOIN yard_blocks bl ON bl.id=s.block_id
        JOIN container_visits cv ON cv.id=ANY(o.visit_ids) AND cv.container_id=p.container_id AND cv.visit_status='active'
        WHERE p.container_id=o.container_id AND p.is_current AND p.removed_at IS NULL AND p.placed_at>=cv.started_at
        ORDER BY p.placed_at DESC LIMIT 1) AS "currentYardLocation",
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT DISTINCT f.draft_id AS "orderId",r.number,
        COALESCE(bill.total,f.assessed_total,r.total) AS total,st.payment_status AS "paymentStatus",
        CASE WHEN st.payment_status='PAID' THEN COALESCE(bill.total,f.assessed_total,r.total,paid.amount) ELSE paid.amount END AS "paidAmount",
        CASE WHEN st.payment_status='PAID' THEN 0 WHEN COALESCE(bill.total,f.assessed_total,r.total) IS NULL THEN NULL
          ELSE greatest(COALESCE(bill.total,f.assessed_total,r.total)-paid.amount,0) END AS "amountDue",
        'VND' AS currency
        FROM export_transport_links a JOIN eport_service_registrations r ON r.id=a.registration_id
        JOIN terminal_departure_fee_obligations f ON f.draft_id=r.draft_id
        JOIN eport_service_order_states st ON st.draft_id=r.draft_id
        LEFT JOIN eport_service_bills bill ON bill.draft_id=r.draft_id
        CROSS JOIN LATERAL (SELECT COALESCE(sum(p.amount),0) AS amount FROM eport_service_payments p
          WHERE p.draft_id=r.draft_id AND p.status='SUCCEEDED') paid
        WHERE a.export_container_id=o.export_container_id) x),'[]'::jsonb) AS charges
      FROM terminal_departure_outcomes o JOIN export_bookings b ON b.id=o.export_booking_id
      JOIN export_voyages v ON v.id=o.voyage_id JOIN containers c ON c.id=o.container_id
      WHERE ($1::uuid IS NULL OR o.id=$1) AND ($2::uuid IS NULL OR o.export_container_id=$2)
        AND ($3::boolean OR ($4::boolean AND EXISTS(SELECT 1 FROM carrier_users cu
          WHERE cu.user_id=$5 AND cu.carrier_id=o.carrier_id)
          AND (SELECT count(*) FROM carrier_users WHERE user_id=$5)=1)
        OR ($6::boolean AND (b.line_user_id=$5 OR EXISTS(SELECT 1 FROM shipping_line_accounts mine
          JOIN shipping_line_accounts owner ON owner.shipping_line_id=mine.shipping_line_id
          WHERE mine.user_id=$5 AND owner.user_id=b.line_user_id))))
        AND ($7::text='all' OR o.outcome=CASE WHEN $7='arrived' THEN 'RETAINED_AT_PORT' ELSE 'CANCELLED_NO_ARRIVAL' END)
      ORDER BY o.recorded_at DESC,o.id LIMIT 50`,[id??null,container?.success?container.data:null,
      staff.includes(actor.role),carriers.includes(actor.role),actor.id,actor.role==='Shipping Line',id?'all':arrival])).rows;
    if(id && !rows.length)throw new NotFoundError('Kết quả đối soát');
    // Resolve the authorized outcome first. All historical lookups use its frozen
    // booking/visit IDs, never the container's latest booking or current vehicle.
    if (id) {
      const details = (await execute(`SELECT
        jsonb_build_object('commodity',to_jsonb(b)->>'commodity_description','type',to_jsonb(e)->>'type_code',
          'seal',to_jsonb(e)->>'seal_number','vgmKg',to_jsonb(e)->>'vgm_kg','cargoType',to_jsonb(e)->>'cargo_type',
          'temperature',to_jsonb(e)->>'target_temperature','unNumber',to_jsonb(e)->>'un_number',
          'dgClass',to_jsonb(e)->>'dg_class','blNumber',to_jsonb(b)->>'bl_number') AS cargo,
        jsonb_build_object('portOfLoading',to_jsonb(v)->>'port_of_loading','portOfDischarge',to_jsonb(v)->>'port_of_discharge',
          'etd',to_jsonb(v)->>'etd','eta',to_jsonb(v)->>'eta','cutoff',to_jsonb(v)->>'cy_cutoff',
          'gateInAt',to_jsonb(e)->>'gate_in_at') AS voyage,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',g.id,'bookingNumber',to_jsonb(g)->>'booking_code',
          'appointmentStart',to_jsonb(g)->>'appointment_start','appointmentEnd',to_jsonb(g)->>'appointment_end',
          'createdAt',to_jsonb(g)->>'created_at') ORDER BY g.id)
          FROM bookings g WHERE g.id=ANY(o.gate_booking_ids)),'[]'::jsonb) AS "gateBookings",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',t.id,'code',t.trip_code,'plate',t.truck_plate,
          'containerNumber',t.container_no,'createdAt',t.created_at,
          'gateInAt',CASE WHEN t.gate_in_at<=o.recorded_at THEN t.gate_in_at END,
          'deliveredAt',CASE WHEN t.container_delivered_at<=o.recorded_at THEN t.container_delivered_at END,
          'completedAt',CASE WHEN t.completed_at<=o.recorded_at THEN t.completed_at END,
          'history',COALESCE((SELECT jsonb_agg(jsonb_build_object('status',h.to_status,'note',h.note,'at',h.changed_at)
            ORDER BY h.changed_at,h.id) FROM transport_trip_history h WHERE h.trip_id=t.id AND h.changed_at<=o.recorded_at),'[]'::jsonb))
          ORDER BY t.created_at,t.id) FROM transport_trips t WHERE t.booking_id=ANY(o.gate_booking_ids)
          AND t.container_no=o.container_no AND t.created_at<=o.recorded_at),'[]'::jsonb) AS trips,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('plate',g.vehicle_plate,'issuedAt',g.issued_at,
          'validFrom',g.valid_from,'validUntil',g.valid_until,'bookingId',g.booking_id) ORDER BY g.issued_at,g.id)
          FROM gate_entry_orders g WHERE g.booking_id=ANY(o.gate_booking_ids) AND g.issued_at<=o.recorded_at),'[]'::jsonb) AS vehicles,
        o.recorded_at AS "historyUntil"
        FROM terminal_departure_outcomes o JOIN export_bookings b ON b.id=o.export_booking_id
        JOIN export_booking_containers e ON e.id=o.export_container_id JOIN export_voyages v ON v.id=o.voyage_id
        WHERE o.id=$1`, [id])).rows[0];
      return { ...rows[0], ...details };
    }
    return id?rows[0]:{items:rows};
  };
  router.get('/',async(req,res,next)=>{try{sendSuccess(res,await read(req))}catch(e){next(e)}});
  router.get('/:id',async(req,res,next)=>{try{sendSuccess(res,await read(req,req.params.id))}catch(e){next(e)}});

  // ---- Xử lý cont rớt tàu: chủ hàng chọn, hãng tàu xác nhận. Kiểm tra nghiệp vụ & quyền nằm trong hàm DB (migration 114).
  const rate20=Number(process.env.ROLLOVER_STORAGE_FEE_PER_DAY_20||50000), rate40=Number(process.env.ROLLOVER_STORAGE_FEE_PER_DAY_40||100000);
  const freeDays=Number(process.env.FREE_STORAGE_DAYS||5);
  const pickupDays=Number(process.env.ROLLOVER_TAKEBACK_PICKUP_DAYS||3);
  const business=async<T>(fn:()=>Promise<T>)=>{
    try { return await fn(); }
    catch(e:any){ if(['P0001','23514','23505'].includes(e?.code)) throw new ConflictError(e.code==='23505'?'Container đã có yêu cầu xử lý đang chờ hoặc đã được duyệt.':e.message); throw e; }
  };
  const uuid=(v:unknown,label:string)=>{const p=z.string().uuid().safeParse(v); if(!p.success) throw new ValidationError(`${label} không hợp lệ.`); return p.data;};
  // Chuyến thay thế chủ hàng được chọn: kiểm tra bằng cùng hàm DB dùng khi gửi/duyệt; kèm phí lưu bãi dự kiến nếu lỗi phía chủ hàng.
  router.get('/:id/voyages',async(req:AuthorizedRequest,res,next)=>{try{
    const item:any=await read(req,req.params.id);
    if(item.outcome!=='RETAINED_AT_PORT') return sendSuccess(res,{items:[]});
    const rows=(await execute(`SELECT v.id,v.vessel_name AS "vesselName",v.voyage_number AS "voyageNumber",v.etd,v.cy_cutoff AS "cyCutoff",v.port_of_discharge AS "portOfDischarge",
        CASE WHEN ($2::jsonb->>'payer')='CARRIER' THEN greatest(0,ceil(extract(epoch FROM (v.etd-greatest(o.recorded_at,COALESCE(e.gate_in_at,o.recorded_at)+make_interval(days=>$3::int))))/86400.0))::int ELSE 0 END AS "storageDays",
        CASE WHEN left(e.type_code,1)='2' THEN $4::numeric ELSE $5::numeric END AS "ratePerDay"
      FROM terminal_departure_outcomes o JOIN export_booking_containers e ON e.id=o.export_container_id JOIN export_bookings b ON b.id=o.export_booking_id
      JOIN export_voyages v ON export_rollover_voyage_ok(o.voyage_id,v.id,b.port_of_discharge) IS NULL
      WHERE o.id=$1 ORDER BY v.etd`,[item.id,JSON.stringify(item.payerPreview||{}),freeDays,rate20,rate40])).rows
      .map((r:any)=>({...r,estimatedStorageFee:Number(r.storageDays)*Number(r.ratePerDay)}));
    sendSuccess(res,{items:rows});
  }catch(e){next(e)}});
  router.post('/:id/rollover',async(req:AuthorizedRequest,res,next)=>{try{
    const actor=req.departureUser!; if(!carriers.includes(actor.role)) throw new ForbiddenError('Chỉ công ty vận tải (chủ hàng) được chọn hướng xử lý.');
    const id=uuid(req.params.id,'Mã đối soát');
    const body=z.object({decision:z.enum(['NEXT_VOYAGE','TAKE_BACK']),toVoyageId:z.string().uuid().nullish(),note:z.string().max(500).nullish()}).safeParse(req.body||{});
    if(!body.success) throw new ValidationError('Chọn hướng xử lý hợp lệ (đi chuyến sau kèm chuyến tàu, hoặc lấy hàng về).');
    if(body.data.decision==='TAKE_BACK'){
      // Lấy hàng về: duyệt tự động (không cần hãng tàu), mở lệnh lấy cont với hạn lấy (mặc định 3 ngày).
      const out=await business(()=>execute('SELECT take_back_export_rollover($1,$2,$3,$4,$5,$6,$7) AS result',[id,actor.id,body.data.note??null,rate20,rate40,freeDays,pickupDays]));
      return sendSuccess(res,{result:out.rows[0].result,item:await read(req,id)});
    }
    const out=await business(()=>execute('SELECT request_export_rollover($1,$2,$3,$4,$5) AS id',[id,body.data.decision,body.data.toVoyageId??null,actor.id,body.data.note??null]));
    sendSuccess(res,{requestId:out.rows[0].id,item:await read(req,id)});
  }catch(e){next(e)}});
  router.post('/:id/rollover/cancel',async(req:AuthorizedRequest,res,next)=>{try{
    const actor=req.departureUser!; if(!carriers.includes(actor.role)) throw new ForbiddenError();
    const id=uuid(req.params.id,'Mã đối soát');
    const r=(await execute(`SELECT id FROM export_rollover_requests WHERE outcome_id=$1 AND status='PENDING_LINE'`,[id])).rows[0];
    if(!r) throw new ConflictError('Không có yêu cầu đang chờ hãng tàu xác nhận để hủy.');
    await business(()=>execute('SELECT cancel_export_rollover($1,$2)',[r.id,actor.id]));
    sendSuccess(res,{item:await read(req,id)});
  }catch(e){next(e)}});
  router.post('/:id/rollover/decision',async(req:AuthorizedRequest,res,next)=>{try{
    const actor=req.departureUser!; if(actor.role!=='Shipping Line') throw new ForbiddenError('Chỉ hãng tàu được xác nhận yêu cầu.');
    const id=uuid(req.params.id,'Mã đối soát');
    const body=z.object({approve:z.boolean(),note:z.string().max(500).nullish()}).safeParse(req.body||{});
    if(!body.success) throw new ValidationError('Chọn xác nhận hoặc từ chối.');
    const r=(await execute(`SELECT id FROM export_rollover_requests WHERE outcome_id=$1 AND status='PENDING_LINE'`,[id])).rows[0];
    if(!r) throw new ConflictError('Không có yêu cầu đang chờ xác nhận.');
    const out=await business(()=>execute('SELECT decide_export_rollover($1,$2,$3,$4,$5,$6,$7) AS result',[r.id,actor.id,body.data.approve,body.data.note??null,rate20,rate40,freeDays]));
    sendSuccess(res,{result:out.rows[0].result,item:await read(req,id)});
  }catch(e){next(e)}});
  // ---- Lấy hàng về: công ty vận tải đặt lịch, gán xe & tài xế cho lệnh lấy cont đã duyệt (migration 116).
  const openTakeBack=async(outcomeId:string)=>(await execute(`SELECT tb.request_id,tb.carrier_id FROM export_takeback_pickups tb
      JOIN export_rollover_requests r ON r.id=tb.request_id WHERE r.outcome_id=$1 AND r.status='APPROVED' AND r.decision='TAKE_BACK'`,[outcomeId])).rows[0];
  router.get('/:id/take-back/fleet',async(req:AuthorizedRequest,res,next)=>{try{
    const actor=req.departureUser!; if(!carriers.includes(actor.role)) throw new ForbiddenError();
    const id=uuid(req.params.id,'Mã đối soát');
    await read(req,id); // kiểm tra quyền xem đúng container của công ty
    const tb=await openTakeBack(id); if(!tb) throw new ConflictError('Container chưa có lệnh lấy hàng về.');
    const drivers=(await execute(`SELECT d.id,d.full_name AS "fullName",d.phone FROM drivers d WHERE d.carrier_id=$1 AND d.status::text='active' ORDER BY d.full_name`,[tb.carrier_id])).rows;
    const trucks=(await execute(`SELECT t.id,t.plate_number AS "plateNumber",t.driver_id AS "driverId" FROM trucks t WHERE t.carrier_id=$1 AND t.status::text='active' ORDER BY t.plate_number`,[tb.carrier_id])).rows;
    sendSuccess(res,{drivers,trucks});
  }catch(e){next(e)}});
  router.post('/:id/take-back/schedule',async(req:AuthorizedRequest,res,next)=>{try{
    const actor=req.departureUser!; if(!carriers.includes(actor.role)) throw new ForbiddenError('Chỉ công ty vận tải được đặt lịch lấy hàng.');
    const id=uuid(req.params.id,'Mã đối soát');
    const body=z.object({driverId:z.string().uuid(),truckId:z.string().uuid(),appointmentStart:z.string().datetime({offset:true}),appointmentEnd:z.string().datetime({offset:true})}).safeParse(req.body||{});
    if(!body.success) throw new ValidationError('Chọn tài xế, xe và khung giờ lấy hàng hợp lệ.');
    const tb=await openTakeBack(id); if(!tb) throw new ConflictError('Container chưa có lệnh lấy hàng về.');
    const out=await business(()=>execute('SELECT schedule_export_takeback($1,$2,$3,$4,$5,$6) AS result',
      [tb.request_id,actor.id,body.data.driverId,body.data.truckId,body.data.appointmentStart,body.data.appointmentEnd]));
    sendSuccess(res,{result:out.rows[0].result,item:await read(req,id)});
  }catch(e){next(e)}});
  return router;
}
