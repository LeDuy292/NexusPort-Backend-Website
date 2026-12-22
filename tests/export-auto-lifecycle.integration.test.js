'use strict';
const path=require('path');

const {randomUUID}=require('crypto');
const integration=process.env.RUN_EXPORT_INTAKE_DB_TESTS==='1'?describe:describe.skip;
integration('Automatic export lifecycle event ordering (connection-local fixtures)',()=>{
 let db;
 const id=Object.fromEntries(['export','exportBooking','voyage','container','shippingDeclaration','transportDeclaration','carrier','gateBooking','visit','registration','slot','block','task','otherContainer'].map(k=>[k,randomUUID()]));
 beforeAll(async()=>{
  require('dotenv').config({path:path.resolve(__dirname,'../node-core/.env'),quiet:true});
  const raw=process.env.DATABASE_URL;
  db=new(require('pg').Client)({connectionString:raw.replace(/\?.*/,''),ssl:/sslmode=(?!disable)/.test(raw)||process.env.DB_SSL==='true'||process.env.DB_SSL_MODE==='require'?{rejectUnauthorized:false}:false,connectionTimeoutMillis:10000});
  await db.connect();
  await db.query(`
   CREATE TEMP TABLE export_transport_links(gate_booking_id uuid PRIMARY KEY,export_container_id uuid,container_visit_id uuid,registration_id uuid);
   CREATE TEMP TABLE export_booking_containers(id uuid PRIMARY KEY,export_booking_id uuid,container_id uuid,declaration_id uuid,container_no text,seal_number text,vgm_kg numeric,cargo_type text,status text,active bool,gate_in_at timestamptz,customs_cleared bool);
   CREATE TEMP TABLE export_bookings(id uuid PRIMARY KEY,carrier_id uuid,voyage_id uuid,status text,port_status text,version int,updated_at timestamptz);
   CREATE TEMP TABLE export_voyages(id uuid PRIMARY KEY,departed_at timestamptz,status text DEFAULT 'Open');
   CREATE TEMP TABLE bookings(id uuid PRIMARY KEY,carrier_id uuid,booking_type text,status text);
   CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid,declaration_id uuid);
   CREATE TEMP TABLE containers(id uuid PRIMARY KEY,container_no text,status text,updated_at timestamptz);
   CREATE TEMP TABLE container_visits(id uuid PRIMARY KEY,container_id uuid,declaration_id uuid,visit_status text,started_at timestamptz);
   CREATE TEMP TABLE container_declarations(id uuid PRIMARY KEY,container_id uuid,carrier_id uuid,seal_number text,gross_weight_kg numeric,cargo_type public.cargo_type,load_status text);
   CREATE TEMP TABLE eport_service_registrations(id uuid PRIMARY KEY,draft_id uuid,carrier_id uuid,snapshot jsonb);
   CREATE TEMP TABLE gate_transactions(id uuid PRIMARY KEY,booking_id uuid,gate_type text,status text,container_number text,actual_seal_number text,completed_at timestamptz,checked_at timestamptz);
   CREATE TEMP TABLE export_gate_links(gate_booking_id uuid PRIMARY KEY,export_booking_id uuid,export_container_id uuid);
   CREATE TEMP TABLE terminal_vessel_calls(call_key text,version int);
   CREATE TEMP TABLE export_history(id uuid,export_booking_id uuid,voyage_id uuid,event text,description text,actor_id uuid);
   CREATE TEMP TABLE export_outbox(id uuid,export_booking_id uuid,voyage_id uuid,version int,event text,payload jsonb,delivered_at timestamptz);
   CREATE TEMP TABLE yard_tasks("Id" uuid,"ContainerNo" text DEFAULT 'TEST5202012',"Status" text DEFAULT 'Assigned',"ContainerId" uuid,booking_id uuid,container_visit_id uuid,"IsDeleted" bool,"OperationType" text,"CreatedAt" timestamptz,"ToLocation" text,"CompletedLocation" text,"EndTime" timestamptz,"UpdatedAt" timestamptz);
   CREATE TEMP TABLE eir_transactions(id uuid,container_visit_id uuid,declaration_id uuid,eir_status text,source_system text,raw_payload jsonb,location_code text,issued_at timestamptz);
   CREATE TEMP TABLE yard_slots(id uuid PRIMARY KEY,block_id uuid,bay int,row_no int,tier int,status public.yard_slot_status,module_start int,module_span int);
   CREATE TEMP TABLE yard_blocks(id uuid,code text);
   CREATE TEMP TABLE container_positions(id uuid PRIMARY KEY,container_id uuid,slot_id uuid,placed_by uuid,placed_at timestamptz,is_current bool);
   CREATE TEMP TABLE yard_slot_reservations(container_id uuid,slot_id uuid,reserved_from timestamptz,reserved_to timestamptz);
   CREATE TEMP TABLE export_customs_verification_links(export_container_id uuid PRIMARY KEY,verification_id uuid,updated_at timestamptz DEFAULT now());
   CREATE TEMP TABLE eport_customs_verifications(id uuid PRIMARY KEY,draft_id uuid,flow text,customs_status text,clearance_status text,verified_by uuid,verified_at timestamptz);
   CREATE TRIGGER fixture_customs AFTER INSERT OR UPDATE ON eport_customs_verifications FOR EACH ROW EXECUTE FUNCTION project_export_customs_decision();
   CREATE TRIGGER fixture_link_customs AFTER INSERT ON export_transport_links FOR EACH ROW EXECUTE FUNCTION project_linked_export_customs();
   CREATE TRIGGER fixture_task AFTER INSERT OR UPDATE OF "Status" ON yard_tasks FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();
   CREATE TRIGGER fixture_eir AFTER INSERT OR UPDATE OF eir_status ON eir_transactions FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();
   CREATE TRIGGER fixture_eligibility AFTER UPDATE OF status,port_status ON export_bookings
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.port_status IS DISTINCT FROM NEW.port_status) EXECUTE FUNCTION project_export_booking_eligibility();
   CREATE TRIGGER fixture_gate AFTER INSERT ON gate_transactions FOR EACH ROW EXECUTE FUNCTION auto_record_export_receipt();
   CREATE TRIGGER fixture_visit AFTER UPDATE ON container_visits FOR EACH ROW EXECUTE FUNCTION auto_record_export_visit_receipt();
   INSERT INTO export_voyages(id,departed_at) VALUES('${id.voyage}',NULL);
   INSERT INTO export_bookings VALUES('${id.exportBooking}','${id.carrier}','${id.voyage}','ContainersDeclared','Accepted',1,now());
   INSERT INTO export_booking_containers VALUES('${id.export}','${id.exportBooking}','${id.container}','${id.shippingDeclaration}','TEST5202012','SEAL',36000,'general','Expected',true,NULL,false);
   INSERT INTO bookings VALUES('${id.gateBooking}','${id.carrier}','dropoff','ready');
   INSERT INTO containers VALUES('${id.container}','TEST5202012','expected',now());
   INSERT INTO container_declarations VALUES('${id.transportDeclaration}','${id.container}','${id.carrier}','SEAL',36000,'general','full');
   INSERT INTO container_visits VALUES('${id.visit}','${id.container}','${id.transportDeclaration}','planned',NULL);
   INSERT INTO booking_containers VALUES('${id.gateBooking}','${id.container}','${id.visit}','${id.transportDeclaration}');
   INSERT INTO terminal_vessel_calls VALUES('export:${id.voyage}',1);
   INSERT INTO eport_service_registrations VALUES('${id.registration}','${id.registration}','${id.carrier}',
     '${JSON.stringify({content:{flow:'EXPORT',source:{bookingMode:'LINKED',bookingId:id.exportBooking}}})}'::jsonb);
   INSERT INTO yard_blocks VALUES('${id.block}','A01');
   INSERT INTO yard_slots VALUES('${id.slot}','${id.block}',6,1,1,'reserved',3,2);
   INSERT INTO yard_tasks("Id","ContainerId",booking_id,container_visit_id,"IsDeleted","OperationType","CreatedAt","ToLocation","CompletedLocation","EndTime","UpdatedAt") VALUES('${id.task}','${id.container}','${id.gateBooking}','${id.visit}',false,'Unload',now(),'A01.06.01.1',NULL,NULL,NULL);
  `);
 },60000);
 afterAll(async()=>{if(db)await db.end();});
 beforeEach(async()=>{await db.query('BEGIN');});
 afterEach(async()=>{await db.query('ROLLBACK');});
 const bind=()=>db.query('SELECT bind_export_transport_booking($1,$2,$3)',[id.gateBooking,id.registration,'TEST5202012']);
 const approve=()=>db.query("INSERT INTO eport_customs_verifications VALUES($1,$2,'EXPORT','CUSTOMS_APPROVED','CLEARED',$3,now())",[randomUUID(),id.registration,id.carrier]);
 const enter=async()=>{
  await bind();
  await db.query("INSERT INTO gate_transactions VALUES($1,$2,'gate_in','completed','TEST5202012',NULL,now(),now())",[randomUUID(),id.gateBooking]);
  await db.query("UPDATE container_visits SET visit_status='active',started_at=now(); UPDATE yard_tasks SET \"CreatedAt\"=now()");
 };
 const eir=(status='issued')=>db.query("INSERT INTO eir_transactions VALUES($1,$2,$3,$4,'yard_inspection',$5,'A01.06.01.1',now())",[randomUUID(),id.visit,id.transportDeclaration,status,JSON.stringify({sourceBookingId:id.gateBooking})]);
 const state=async()=>({...(await db.query('SELECT status,customs_cleared FROM export_booking_containers WHERE id=$1',[id.export])).rows[0],positions:(await db.query('SELECT count(*)::int n FROM container_positions WHERE is_current')).rows[0].n});
 test('approval first, then physical Gate In, task completion and EIR automatically converge',async()=>{
  await approve();await enter();
  expect(await state()).toEqual({status:'GateIn',customs_cleared:true,positions:0});
  await db.query('UPDATE yard_tasks SET "Status"=\'Completed\'');await eir();
  expect(await state()).toEqual({status:'GateIn',customs_cleared:true,positions:1});
 });
 test('yard first, then explicit approval automatically clears the received container',async()=>{
  await enter();await eir();await db.query('UPDATE yard_tasks SET "Status"=\'Completed\'');
  expect(await state()).toEqual({status:'GateIn',customs_cleared:false,positions:1});
  await approve();expect(await state()).toEqual({status:'GateIn',customs_cleared:true,positions:1});
 });
 test('draft-to-issued EIR publishes inventory without another task update',async()=>{
  await enter();await db.query('UPDATE yard_tasks SET "Status"=\'Completed\'');await eir('draft');
  expect((await state()).positions).toBe(0);
  await db.query("UPDATE eir_transactions SET eir_status='issued'");expect((await state()).positions).toBe(1);
 });
 test('inserting an already completed task publishes the exact prior issued EIR',async()=>{
  await enter();await db.query('DELETE FROM yard_tasks');await eir();expect((await state()).positions).toBe(0);
  await db.query(`INSERT INTO yard_tasks("Id","ContainerId",booking_id,container_visit_id,"IsDeleted","OperationType","CreatedAt","ToLocation","Status")
   VALUES($1,$2,$3,$4,false,'Unload',now(),'A01.06.01.1','Completed')`,[id.task,id.container,id.gateBooking,id.visit]);
  expect((await state()).positions).toBe(1);
 });
 test('an approval deferred by port status is projected when the booking becomes accepted',async()=>{
  await bind();await db.query("UPDATE export_bookings SET port_status='Pending'");await approve();
  expect((await state()).customs_cleared).toBe(false);
  await db.query("UPDATE export_bookings SET port_status='Accepted'");expect((await state()).customs_cleared).toBe(true);
 });
 test('one registration decision updates every exact linked container in that order',async()=>{
  await bind();const second=randomUUID(),number='TEST5202028',visit=randomUUID(),booking=randomUUID(),declaration=randomUUID(),physical=randomUUID();
  await db.query("INSERT INTO containers VALUES($1,$2,'expected',now())",[physical,number]);
  await db.query("INSERT INTO container_declarations SELECT $1,$2,carrier_id,seal_number,gross_weight_kg,cargo_type,load_status FROM container_declarations LIMIT 1",[declaration,physical]);
  await db.query("INSERT INTO export_booking_containers SELECT $1,export_booking_id,$2,$3,$4,seal_number,vgm_kg,cargo_type,'Expected',true,NULL,false FROM export_booking_containers LIMIT 1",[second,physical,declaration,number]);
  await db.query("INSERT INTO bookings SELECT $1,carrier_id,booking_type,status FROM bookings LIMIT 1",[booking]);
  await db.query("INSERT INTO container_visits VALUES($1,$2,$3,'planned',NULL)",[visit,physical,declaration]);
  await db.query('INSERT INTO booking_containers VALUES($1,$2,$3,$4)',[booking,physical,visit,declaration]);
  await db.query('SELECT bind_export_transport_booking($1,$2,$3)',[booking,id.registration,number]);await approve();
  expect((await db.query('SELECT count(*)::int n FROM export_booking_containers WHERE customs_cleared')).rows[0].n).toBe(2);
 });
});
