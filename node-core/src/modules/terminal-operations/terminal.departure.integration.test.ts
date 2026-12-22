import { Client } from 'pg';
import { randomUUID } from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createDepartureOutcomesRouter } from './departure-outcomes.controller';
import { errorHandler } from '../../api/middleware/error.middleware';
const suite=process.env.RUN_DEPARTURE_DB_TESTS==='1'?describe:describe.skip;
suite('departure reconciliation on an isolated local PostgreSQL database',()=>{
 let db:Client,ids:string[];
 const rows=async(sql:string,args:unknown[]=[]) => (await db.query(sql,args)).rows;
 beforeAll(async()=>{
  const u=new URL(process.env.DATABASE_URL!);
  if(u.hostname!=='127.0.0.1'||u.pathname!=='/nexusport_departure_check')throw Error('Dedicated local departure database required');
  db=new Client({connectionString:u.toString(),connectionTimeoutMillis:5000});await db.connect();
 });
 afterAll(async()=>{if(db)await db.end()});
 beforeEach(async()=>{
  ids=Array.from({length:22},()=>randomUUID());
  const [voyage,booking,c1,c2,e1,e2,carrier,g1,g2,v1,v2,slot,block,r1,r2,d1,d2,actor,user,other]=ids;
  await db.query(`BEGIN; SET LOCAL search_path=pg_temp,public;
   CREATE TEMP TABLE export_voyages(id uuid PRIMARY KEY,status text) ON COMMIT DROP;
   CREATE TEMP TABLE export_bookings(id uuid PRIMARY KEY,voyage_id uuid,carrier_id uuid,booking_no text,status text,version int,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE export_booking_containers(id uuid PRIMARY KEY,export_booking_id uuid,container_id uuid,container_no text,status text,active boolean,
     gate_in_at timestamptz,loaded_at timestamptz,exclusion_reason text,departure_outcome text,departure_recorded_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE containers(id uuid PRIMARY KEY,status text) ON COMMIT DROP;
   CREATE TEMP TABLE bookings(id uuid PRIMARY KEY,status text,trip_status text,canceled_at timestamptz,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE export_transport_links(gate_booking_id uuid,export_container_id uuid,registration_id uuid,container_visit_id uuid) ON COMMIT DROP;
   CREATE TEMP TABLE export_gate_links(gate_booking_id uuid,export_container_id uuid) ON COMMIT DROP;
   CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid) ON COMMIT DROP;
   CREATE TEMP TABLE container_visits(id uuid PRIMARY KEY,container_id uuid,visit_status text,started_at timestamptz,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE gate_transactions(booking_id uuid,gate_type text,status text) ON COMMIT DROP;
   CREATE TEMP TABLE container_positions(container_id uuid,slot_id uuid,is_current boolean,removed_at timestamptz,placed_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE yard_slots(id uuid,block_id uuid,bay int,row_no int,tier int) ON COMMIT DROP;
   CREATE TEMP TABLE yard_blocks(id uuid,code text) ON COMMIT DROP;
   CREATE TEMP TABLE terminal_departure_outcomes(LIKE public.terminal_departure_outcomes INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP;
   CREATE TEMP TABLE terminal_departure_fee_obligations(LIKE public.terminal_departure_fee_obligations INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP;
   CREATE UNIQUE INDEX ON terminal_departure_fee_obligations(draft_id);
   CREATE TEMP TABLE eport_service_registrations(id uuid,draft_id uuid,carrier_id uuid,total numeric,snapshot jsonb) ON COMMIT DROP;
   CREATE TEMP TABLE eport_service_bills(id uuid DEFAULT gen_random_uuid(),draft_id uuid,total numeric,fees jsonb,created_at timestamptz DEFAULT now()) ON COMMIT DROP;
   CREATE TEMP TABLE eport_service_order_states(draft_id uuid,status text,payment_status text,version int,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE transport_trips(booking_id uuid,status text,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE gate_entry_orders(booking_id uuid,status text) ON COMMIT DROP;
   CREATE TEMP TABLE booking_dispatch_state(booking_id uuid,status text,action text,message text,version int,updated_at timestamptz) ON COMMIT DROP;
   CREATE TEMP TABLE yard_tasks(booking_id uuid,container_visit_id uuid,"Status" text,"UpdatedAt" timestamptz,"IsDeleted" boolean) ON COMMIT DROP;
   CREATE TEMP TABLE export_source_reservations(export_booking_id uuid,container_id uuid,active boolean) ON COMMIT DROP;
   CREATE TEMP TABLE export_history(id uuid,export_booking_id uuid,voyage_id uuid,event text,actor_id uuid,description text) ON COMMIT DROP;
   CREATE TEMP TABLE cargo_notifications(LIKE public.cargo_notifications INCLUDING DEFAULTS) ON COMMIT DROP;
   CREATE TEMP TABLE carrier_users(user_id uuid,carrier_id uuid) ON COMMIT DROP;
   CREATE TEMP TABLE users(id uuid,role text,is_active boolean) ON COMMIT DROP;
   CREATE TEMP TABLE eport_service_refunds(draft_id uuid,status text) ON COMMIT DROP;
   CREATE TRIGGER fixture_gate BEFORE INSERT OR UPDATE ON gate_transactions FOR EACH ROW EXECUTE FUNCTION guard_departure_entry();
   CREATE TRIGGER fixture_order BEFORE INSERT OR UPDATE ON gate_entry_orders FOR EACH ROW EXECUTE FUNCTION guard_departure_entry();
   CREATE TRIGGER fixture_booking BEFORE UPDATE OF status ON bookings FOR EACH ROW EXECUTE FUNCTION keep_departure_operations_closed();
   CREATE TRIGGER fixture_visit BEFORE UPDATE OF visit_status ON container_visits FOR EACH ROW EXECUTE FUNCTION keep_departure_operations_closed();
   CREATE TRIGGER fixture_refund BEFORE INSERT OR UPDATE ON eport_service_refunds FOR EACH ROW EXECUTE FUNCTION preserve_departure_fees();
   CREATE TRIGGER fixture_bill BEFORE UPDATE OF total ON eport_service_bills FOR EACH ROW EXECUTE FUNCTION preserve_departure_fees();`);
  await db.query(`ALTER TABLE export_voyages ADD COLUMN vessel_name text DEFAULT 'TEST SHIP',ADD COLUMN voyage_number text DEFAULT 'TEST-V1',ADD COLUMN departed_at timestamptz;
    ALTER TABLE export_bookings ADD COLUMN line_user_id uuid;
    ALTER TABLE eport_service_registrations ADD COLUMN number text DEFAULT 'DV-FIXTURE';
    CREATE TEMP TABLE eport_service_payments(draft_id uuid,amount numeric,status text) ON COMMIT DROP;
    CREATE TEMP TABLE shipping_line_accounts(user_id uuid,shipping_line_id uuid) ON COMMIT DROP;`);
  await db.query(`CREATE TRIGGER fixture_capture_bill AFTER INSERT ON eport_service_bills FOR EACH ROW EXECUTE FUNCTION capture_departure_published_fee();
    CREATE TRIGGER fixture_reject_bill BEFORE UPDATE OF status ON eport_service_order_states FOR EACH ROW EXECUTE FUNCTION reject_departure_fee_rejection();`);
  await db.query("INSERT INTO export_voyages(id,status) VALUES($1,'Loading')",[voyage]);
  await db.query("INSERT INTO export_bookings(id,voyage_id,carrier_id,booking_no,status,version,updated_at) VALUES($1,$2,$3,'BK-DEPART','GateIn',1,now())",[booking,voyage,carrier]);
  await db.query("INSERT INTO containers VALUES($1,'expected'),($2,'in_yard')",[c1,c2]);
  await db.query(`INSERT INTO export_booking_containers(id,export_booking_id,container_id,container_no,status,active,gate_in_at)
    VALUES($1,$3,$4,'NOARRIVAL001','Expected',true,NULL),($2,$3,$5,'INYARD00002','GateIn',true,now()-interval '1 hour')`,[e1,e2,booking,c1,c2]);
  await db.query("INSERT INTO bookings VALUES($1,'ready','Assigned',NULL,now()),($2,'completed','Completed',NULL,now())",[g1,g2]);
  await db.query('INSERT INTO export_transport_links VALUES($1,$2,$3,$4),($5,$6,$7,$8)',[g1,e1,r1,v1,g2,e2,r2,v2]);
  await db.query('INSERT INTO export_gate_links VALUES($1,$2)',[g2,e2]);
  await db.query('INSERT INTO booking_containers VALUES($1,$2,$3),($4,$5,$6)',[g1,c1,v1,g2,c2,v2]);
  await db.query("INSERT INTO container_visits VALUES($1,$2,'planned',NULL,now()),($3,$4,'active',now()-interval '1 hour',now())",[v1,c1,v2,c2]);
  await db.query("INSERT INTO gate_transactions VALUES($1,'gate_in','completed')",[g2]);
  await db.query("INSERT INTO yard_blocks VALUES($1,'C10');",[block]);
  await db.query('INSERT INTO yard_slots VALUES($1,$2,1,1,1)',[slot,block]);
  await db.query("INSERT INTO container_positions VALUES($1,$2,true,NULL,now()-interval '30 minutes')",[c2,slot]);
  await db.query(`INSERT INTO eport_service_registrations(id,draft_id,carrier_id,total,snapshot) VALUES($1,$2,$3,120000,'{"original":"immutable"}'),($4,$5,$3,200000,'{"original":"immutable"}')`,[r1,d1,carrier,r2,d2]);
  await db.query("INSERT INTO eport_service_bills(draft_id,total,fees) VALUES($1,120000,'[]'),($2,200000,'[]')",[d1,d2]);
  await db.query("INSERT INTO eport_service_order_states VALUES($1,'APPROVED','UNPAID',1,now()),($2,'APPROVED','PAID',1,now())",[d1,d2]);
  await db.query("INSERT INTO transport_trips VALUES($1,'Assigned',now())",[g1]);
  await db.query("INSERT INTO gate_entry_orders VALUES($1,'active')",[g1]);
  await db.query("INSERT INTO booking_dispatch_state VALUES($1,'acknowledged','open',NULL,1,now())",[g1]);
  await db.query("INSERT INTO yard_tasks VALUES($1,$2,'Assigned',now(),false),($3,$4,'Completed',now(),false)",[g1,v1,g2,v2]);
  await db.query('INSERT INTO export_source_reservations VALUES($1,$2,true),($1,$3,true)',[booking,c1,c2]);
  await db.query("INSERT INTO users VALUES($1,'Dispatcher',true),($2,'Transport Company',true),($3,'Transport Company',true)",[actor,user,other]);
  await db.query('INSERT INTO carrier_users VALUES($1,$2),($3,$4)',[user,carrier,other,randomUUID()]);
 });
 afterEach(async()=>{await db.query('ROLLBACK')});
 const reconcile=()=>rows('SELECT reconcile_export_departure($1,$2) result',[ids[0],ids[17]]);
 const expectRejected=async(sql:string,args:unknown[],pattern:RegExp)=>{
  await db.query('SAVEPOINT invalid');await expect(db.query(sql,args)).rejects.toThrow(pattern);await db.query('ROLLBACK TO SAVEPOINT invalid');
 };
 it('cancels unreceived cargo everywhere and preserves actual yard inventory',async()=>{
  expect((await reconcile())[0].result).toEqual({cancelled:1,retained:1});
  expect((await rows('SELECT status FROM bookings WHERE id=$1',[ids[7]]))[0].status).toBe('canceled');
  expect((await rows('SELECT status FROM transport_trips'))[0].status).toBe('Cancelled');
  expect((await rows('SELECT status FROM gate_entry_orders'))[0].status).toBe('revoked');
  expect((await rows('SELECT visit_status FROM container_visits WHERE id=$1',[ids[9]]))[0].visit_status).toBe('canceled');
  expect((await rows('SELECT visit_status FROM container_visits WHERE id=$1',[ids[10]]))[0].visit_status).toBe('active');
  expect((await rows('SELECT * FROM container_positions'))[0].is_current).toBe(true);
  expect((await rows('SELECT status FROM containers WHERE id=$1',[ids[3]]))[0].status).toBe('in_yard');
 });
 it('keeps registered fees, payment status and original snapshots unchanged in both cases',async()=>{
  const before=await rows('SELECT * FROM eport_service_registrations ORDER BY id');
  await reconcile();
  expect(await rows('SELECT * FROM eport_service_registrations ORDER BY id')).toEqual(before);
  expect((await rows('SELECT sum(assessed_total)::int total FROM terminal_departure_fee_obligations'))[0].total).toBe(320000);
  expect((await rows('SELECT payment_status FROM eport_service_order_states ORDER BY draft_id')).map(x=>x.payment_status).sort()).toEqual(['PAID','UNPAID']);
  await expectRejected('UPDATE eport_service_bills SET total=0 WHERE draft_id=$1',[ids[15]],/Không được giảm/);
  await expectRejected("INSERT INTO eport_service_refunds VALUES($1,'CANCEL_REQUESTED')",[ids[15]],/đủ phí/);
 });
 it('notifies only the owning company with a clickable persistent outcome',async()=>{
  await reconcile();const notices=await rows('SELECT * FROM cargo_notifications');
  expect(notices).toHaveLength(2);expect(notices.every(x=>x.recipient_user_id===ids[18])).toBe(true);
  expect(notices.every(x=>x.action_url.startsWith('/departure-outcomes/'))).toBe(true);
  expect(notices.every(x=>x.data.feePolicy==='FULL_REGISTERED')).toBe(true);
  await reconcile();expect(await rows('SELECT * FROM cargo_notifications')).toHaveLength(2);
 });
 it('the details API authorizes actual company membership and never exposes another company records',async()=>{
  await reconcile();
  const oldSecret=process.env.JWT_SECRET;process.env.JWT_SECRET='departure-local-auth-tests-only';
  try {
   const app=express();app.use('/outcomes',createDepartureOutcomesRouter((sql,args)=>db.query(sql,args)));app.use(errorHandler);
   const token=(user:string)=>jwt.sign({sub:user,role:'Administrator'},process.env.JWT_SECRET!);
   expect((await request(app).get('/outcomes')).status).toBe(401);
   const own=await request(app).get('/outcomes').auth(token(ids[18]),{type:'bearer'});
   expect(own.status).toBe(200);expect(own.body.data.items).toHaveLength(2);
   const paid=own.body.data.items.find((x:any)=>x.containerNumber==='INYARD00002').charges[0];
   expect(paid).toMatchObject({paymentStatus:'PAID',paidAmount:200000,amountDue:0});
   const id=own.body.data.items[0].id;
   expect(own.body.data.items[0].charges).toHaveLength(1);
   const other=await request(app).get('/outcomes').auth(token(ids[19]),{type:'bearer'});
   expect(other.status).toBe(200);expect(other.body.data.items).toHaveLength(0);
   expect((await request(app).get('/outcomes/'+id).auth(token(ids[19]),{type:'bearer'})).status).toBe(404);
  } finally { if(oldSecret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=oldSecret; }
 });
 it('rejects stale entry permits, actual late gate-in, and attempts to reactivate a canceled stay',async()=>{
  await reconcile();
  await expectRejected("UPDATE gate_entry_orders SET status='active' WHERE booking_id=$1",[ids[7]],/đã đóng/);
  await expectRejected("INSERT INTO gate_transactions VALUES($1,'gate_in','completed')",[ids[7]],/đã đóng/);
  await expectRejected("UPDATE container_visits SET visit_status='active' WHERE id=$1",[ids[9]],/đã hủy/);
  await db.query("UPDATE bookings SET status='ready' WHERE id=$1",[ids[7]]);
  expect((await rows('SELECT status FROM bookings WHERE id=$1',[ids[7]]))[0].status).toBe('canceled');
 });
 it('does not classify an unrelated older yard stay as receipt of the current export',async()=>{
  await db.query('INSERT INTO container_positions VALUES($1,$2,true,NULL,now())',[ids[2],ids[11]]);
  await reconcile();
  expect((await rows('SELECT outcome FROM terminal_departure_outcomes WHERE export_container_id=$1',[ids[4]]))[0].outcome).toBe('CANCELLED_NO_ARRIVAL');
 });
 it('does not change loaded cargo and can reconcile zero loaded containers',async()=>{
  await db.query("UPDATE export_booking_containers SET status='Loaded' WHERE id=$1",[ids[5]]);
  expect((await reconcile())[0].result).toEqual({cancelled:1,retained:0});
  expect((await rows('SELECT status FROM export_booking_containers WHERE id=$1',[ids[5]]))[0].status).toBe('Loaded');
  expect((await rows('SELECT status FROM export_bookings'))[0].status).toBe('Loaded');
 });
 it('does not reopen or charge older canceled/rejected commercial bookings outside the current plan',async()=>{
  await db.query("UPDATE export_bookings SET status='Cancelled'");
  expect((await reconcile())[0].result).toEqual({cancelled:0,retained:0});
  expect(await rows('SELECT * FROM terminal_departure_fee_obligations')).toHaveLength(0);
  expect(await rows('SELECT * FROM cargo_notifications')).toHaveLength(0);
  expect((await rows('SELECT status,version FROM export_bookings'))[0]).toMatchObject({status:'Cancelled',version:1});
 });
 it('projects the result onto operational manifest nodes without changing documents or fees',async()=>{
  await reconcile();
  const payload={containers:[{containerNumber:'NOARRIVAL001'},{containerId:ids[3]}],documents:[{containerNumber:'NOARRIVAL001',status:'ISSUED'}],portBill:{total:320000,status:'PAID'}};
  const updated=(await rows('SELECT apply_departure_outcomes($1::jsonb,$2) payload',[JSON.stringify(payload),ids[0]]))[0].payload;
  expect(updated.containers[0]).toMatchObject({status:'Cancelled',syncDisabled:true,departureOutcome:'CANCELLED_NO_ARRIVAL'});
  expect(updated.containers[1].departureOutcome).toBe('RETAINED_AT_PORT');
  expect(updated.documents).toEqual(payload.documents);expect(updated.portBill).toEqual(payload.portBill);
 });
 it('cancels whole source and service orders only when all cargo is unreceived, while fees remain payable',async()=>{
  await db.query('DELETE FROM gate_transactions');await db.query('DELETE FROM container_positions');
  await db.query("UPDATE container_visits SET visit_status='planned',started_at=NULL");
  await db.query("UPDATE export_booking_containers SET status='Expected',gate_in_at=NULL");
  expect((await reconcile())[0].result).toEqual({cancelled:2,retained:0});
  expect((await rows('SELECT status FROM export_bookings'))[0].status).toBe('Cancelled');
  expect((await rows('SELECT status FROM eport_service_order_states')).every(x=>x.status==='CANCELLED')).toBe(true);
  expect((await rows('SELECT sum(assessed_total)::int total FROM terminal_departure_fee_obligations'))[0].total).toBe(320000);
 });
 it('retains the full amount even when the first bill is published after departure',async()=>{
  await db.query('DELETE FROM eport_service_bills WHERE draft_id=$1',[ids[15]]);
  await db.query('UPDATE eport_service_registrations SET total=NULL WHERE draft_id=$1',[ids[15]]);
  await reconcile();
  await db.query("INSERT INTO eport_service_bills(draft_id,total,fees) VALUES($1,150000,'[]')",[ids[15]]);
  expect((await rows('SELECT assessed_total::int amount FROM terminal_departure_fee_obligations WHERE draft_id=$1',[ids[15]]))[0].amount).toBe(150000);
  await expectRejected('UPDATE eport_service_bills SET total=0 WHERE draft_id=$1',[ids[15]],/Không được giảm/);
  await expectRejected("UPDATE eport_service_order_states SET status='REJECTED' WHERE draft_id=$1",[ids[15]],/không được xóa/);
 });
 it('rolls back all operational and financial projections if departure fails afterwards',async()=>{
  await db.query('SAVEPOINT depart');await reconcile();await db.query('ROLLBACK TO SAVEPOINT depart');
  expect(await rows('SELECT * FROM terminal_departure_outcomes')).toHaveLength(0);
  expect(await rows('SELECT * FROM cargo_notifications')).toHaveLength(0);
  expect(await rows('SELECT * FROM terminal_departure_fee_obligations')).toHaveLength(0);
  expect((await rows('SELECT status FROM bookings WHERE id=$1',[ids[7]]))[0].status).toBe('ready');
 });
});
