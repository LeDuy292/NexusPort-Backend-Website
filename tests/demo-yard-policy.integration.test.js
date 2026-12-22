const path=require('path');const {randomUUID}=require('crypto');
const suite=process.env.RUN_DEMO_YARD_DB_TESTS==='1'?describe:describe.skip;
suite('Retired yard data cannot reappear; density stock stays isolated',()=>{
 let db;const old=randomUUID(),density=randomUUID(),fresh=randomUUID(),e=randomUUID(),a=randomUUID(),es=randomUUID(),as=randomUUID();
 beforeAll(async()=>{
  require('dotenv').config({path:path.resolve(__dirname,'../node-core/.env'),quiet:true});const raw=process.env.DATABASE_URL;
  db=new(require('pg').Client)({connectionString:raw.replace(/\?.*/,''),ssl:/sslmode=(?!disable)/.test(raw)||process.env.DB_SSL==='true'||process.env.DB_SSL_MODE==='require'?{rejectUnauthorized:false}:false});await db.connect();
  await db.query(`CREATE TEMP TABLE containers(id uuid,container_no text);
   CREATE TEMP TABLE yard_demo_container_policy(container_id uuid,mode text);
   CREATE TEMP TABLE yard_blocks(id uuid,code text);CREATE TEMP TABLE yard_slots(id uuid,block_id uuid);
   CREATE TEMP TABLE booking_containers(container_id uuid,container_visit_id uuid,booking_id uuid);
   CREATE TEMP TABLE bookings(id uuid,status text,trip_status text);
   CREATE TEMP TABLE transport_trips(container_no text,status text);
   CREATE TEMP TABLE eport_service_registrations(draft_id uuid,snapshot jsonb);
   CREATE TEMP TABLE eport_service_order_states(draft_id uuid,status text);
   CREATE TRIGGER booking_closed BEFORE INSERT OR UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
   CREATE TRIGGER trip_closed BEFORE INSERT OR UPDATE ON transport_trips FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
   CREATE TRIGGER order_closed BEFORE INSERT OR UPDATE ON eport_service_order_states FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
   CREATE TEMP TABLE container_positions(container_id uuid,slot_id uuid,is_current bool);
   CREATE TEMP TABLE persistent_yard_reservations(container_no text,block_code text);
   CREATE TEMP TABLE yard_tasks("ContainerId" uuid,"Status" text,"IsDeleted" bool);
   CREATE TRIGGER booking_guard BEFORE INSERT ON booking_containers FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
   CREATE TRIGGER position_guard BEFORE INSERT ON container_positions FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
   CREATE TRIGGER persistent_guard BEFORE INSERT ON persistent_yard_reservations FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
   CREATE TRIGGER task_guard BEFORE INSERT ON yard_tasks FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
   INSERT INTO containers VALUES('${old}','OLD001'),('${density}','DENSITY001'),('${fresh}','FRESH001');
   INSERT INTO bookings VALUES('11111111-1111-4111-8111-111111111111','ready','Scheduled'); INSERT INTO booking_containers VALUES('${old}',NULL,'11111111-1111-4111-8111-111111111111');
   INSERT INTO yard_demo_container_policy VALUES('${old}','retired'),('${density}','density_only');
   INSERT INTO yard_blocks VALUES('${e}','E04'),('${a}','A01');INSERT INTO yard_slots VALUES('${es}','${e}'),('${as}','${a}');`);
 },60000);
 afterAll(async()=>{if(db)await db.end();});
 test('old stock and E04/F01 density-only stock cannot be assigned to an operational booking',async()=>{
  for(const id of [old,density])await expect(db.query('INSERT INTO booking_containers VALUES($1,NULL)',[id])).rejects.toThrow('demo cũ');
  await expect(db.query('INSERT INTO booking_containers VALUES($1,NULL)',[fresh])).resolves.toBeDefined();
 });
 test('old stock cannot regain a current yard position; a new container can',async()=>{
  await expect(db.query('INSERT INTO container_positions VALUES($1,$2,true)',[old,as])).rejects.toThrow('demo cũ');
  await expect(db.query('INSERT INTO container_positions VALUES($1,$2,true)',[fresh,as])).resolves.toBeDefined();
 });
 test('density-only stock is permitted in E04 but cannot move into operational blocks',async()=>{
  await expect(db.query('INSERT INTO container_positions VALUES($1,$2,true)',[density,es])).resolves.toBeDefined();
  await expect(db.query('INSERT INTO container_positions VALUES($1,$2,true)',[density,as])).rejects.toThrow('demo cũ');
 });
 test('a stale browser cannot restore a retired reservation or active task; history cancellation is allowed',async()=>{
  await expect(db.query("INSERT INTO persistent_yard_reservations VALUES('OLD001','A01')")).rejects.toThrow('demo cũ');
  await expect(db.query("INSERT INTO yard_tasks VALUES($1,'Assigned',false)",[old])).rejects.toThrow('demo cũ');
  await expect(db.query("INSERT INTO yard_tasks VALUES($1,'Cancelled',true)",[old])).resolves.toBeDefined();
 });
 test('old manifest location is quarantined while new container input is untouched',async()=>{
  const input={generatedBookings:[{containerId:'OLD001',yardSlot:'A01.02.01.1'},{containerId:'FRESH001',yardSlot:'A01.06.01.1'}]};
  const output=(await db.query('SELECT retire_demo_manifest_nodes($1::jsonb) value',[JSON.stringify(input)])).rows[0].value;
  expect(output.generatedBookings[0]).toMatchObject({syncDisabled:true,yardReleased:true,yardSlot:null});
  expect(output.generatedBookings[1]).toEqual(input.generatedBookings[1]);
  const replay=(await db.query('SELECT retire_demo_manifest_nodes($1::jsonb) value',[JSON.stringify(output)])).rows[0].value;expect(replay).toEqual(output);
 });
 test('legacy replay cannot reopen retired bookings, trips or service orders; fresh flows are allowed',async()=>{
  await db.query("UPDATE bookings SET status='ready'");
  expect((await db.query('SELECT status FROM bookings')).rows[0].status).toBe('canceled');
  await db.query("INSERT INTO transport_trips VALUES('OLD001','Assigned'),('FRESH001','Assigned')");
  expect((await db.query('SELECT container_no,status FROM transport_trips ORDER BY container_no')).rows).toEqual([{container_no:'FRESH001',status:'Assigned'},{container_no:'OLD001',status:'Cancelled'}]);
  const draft=randomUUID();await db.query('INSERT INTO eport_service_registrations VALUES($1,$2)',[draft,JSON.stringify({containers:[{containerNumber:'OLD001'}]})]);
  await db.query("INSERT INTO eport_service_order_states VALUES($1,'APPROVED')",[draft]);
  expect((await db.query('SELECT status FROM eport_service_order_states')).rows[0].status).toBe('CANCELLED');
 });
});
