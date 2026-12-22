import { Router, Request } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { z } from 'zod';
import { query } from '../../infrastructure/database/db';
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../../shared/errors/app-error';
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
    const container=req.query.exportContainerId ? z.string().uuid().safeParse(req.query.exportContainerId) : null;
    if(container && !container.success)throw new ValidationError('Mã container xuất không hợp lệ.');
    if(id && !z.string().uuid().safeParse(id).success)throw new ValidationError('Mã đối soát không hợp lệ.');
    const rows=(await execute(`SELECT o.id,o.export_container_id AS "exportContainerId",o.export_booking_id AS "exportBookingId",
      o.container_no AS "containerNumber",o.outcome,o.reason,o.recorded_at AS "recordedAt",o.yard_location AS "recordedYardLocation",
      o.fee_policy AS "feePolicy",b.booking_no AS "bookingNumber",v.vessel_name AS "vesselName",v.voyage_number AS "voyageNumber",
      v.departed_at AS "departedAt",c.status::text AS "physicalStatus",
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
      ORDER BY o.recorded_at DESC,o.id LIMIT 50`,[id??null,container?.success?container.data:null,
      staff.includes(actor.role),carriers.includes(actor.role),actor.id,actor.role==='Shipping Line'])).rows;
    if(id && !rows.length)throw new NotFoundError('Kết quả đối soát');
    return id?rows[0]:{items:rows};
  };
  router.get('/',async(req,res,next)=>{try{sendSuccess(res,await read(req))}catch(e){next(e)}});
  router.get('/:id',async(req,res,next)=>{try{sendSuccess(res,await read(req,req.params.id))}catch(e){next(e)}});
  return router;
}
