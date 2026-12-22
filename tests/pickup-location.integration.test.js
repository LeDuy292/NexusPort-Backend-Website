'use strict';
const {randomUUID}=require('crypto');const path=require('path');
const suite=process.env.RUN_PICKUP_LOCATION_DB_TESTS==='1'?describe:describe.skip;
suite('Pickup location uses the exact active physical stay',()=>{
 let db;const ids=Array.from({length:9},()=>randomUUID());const [b,c,v,p,s,bl,trip,manifest,request]=ids;
 beforeAll(async()=>{
  require('dotenv').config({path:path.resolve(__dirname,'../node-core/.env'),quiet:true});const raw=process.env.DATABASE_URL;
  db=new(require('pg').Client)({connectionString:raw.replace(/\?.*/,''),ssl:/sslmode=(?!disable)/.test(raw)||process.env.DB_SSL==='true'||process.env.DB_SSL_MODE==='require'?{rejectUnauthorized:false}:false});await db.connect();
  await db.query(`CREATE TEMP TABLE bookings(id uuid,booking_code text,booking_type text,status text,description text,updated_at timestamptz);
   CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid);
   CREATE TEMP TABLE containers(id uuid,container_no text,status text DEFAULT 'in_yard');
   CREATE TEMP TABLE container_visits(id uuid,container_id uuid,visit_status text);
   CREATE TEMP TABLE container_positions(id uuid,container_id uuid,slot_id uuid,is_current bool);
   CREATE TEMP TABLE yard_slots(id uuid,block_id uuid,bay int,row_no int,tier int);
   CREATE TEMP TABLE yard_blocks(id uuid,code text);
   CREATE TEMP TABLE yard_gate_out_requests(id uuid,booking_code text,container_id text,flow_step int,status text,yard_block text,yard_bay text,yard_row text,yard_tier text,yard_slot text,updated_at timestamptz);
   CREATE TEMP TABLE transport_trips(id uuid,booking_id uuid,status text,yard_block text,yard_slot text,yard_instructions text,updated_at timestamptz);
   CREATE TEMP TABLE shipping_manifests(id uuid,payload jsonb,revision int);
   CREATE TRIGGER fixture_request BEFORE INSERT OR UPDATE OF yard_slot ON yard_gate_out_requests FOR EACH ROW EXECUTE FUNCTION guard_pickup_request_location();
   CREATE TRIGGER fixture_manifest BEFORE INSERT OR UPDATE OF payload ON shipping_manifests FOR EACH ROW EXECUTE FUNCTION guard_pickup_manifest_location();
   CREATE TRIGGER fixture_position AFTER INSERT OR UPDATE OF is_current,slot_id ON container_positions FOR EACH ROW WHEN(NEW.is_current) EXECUTE FUNCTION refresh_linked_pickup_location();
   INSERT INTO bookings VALUES('${b}','BK-PICKUP','pickup','checked_in','C10.06.04.1',now());
   INSERT INTO containers VALUES('${c}','CMAU4012046');INSERT INTO container_visits VALUES('${v}','${c}','active');
   INSERT INTO booking_containers VALUES('${b}','${c}','${v}');INSERT INTO yard_blocks VALUES('${bl}','A01');
   INSERT INTO yard_slots VALUES('${s}','${bl}',2,2,2);INSERT INTO container_positions VALUES('${p}','${c}','${s}',true);
   INSERT INTO transport_trips VALUES('${trip}','${b}','Gate In',NULL,NULL,NULL,now());`);
 },60000);
 afterAll(async()=>{if(db)await db.end();});
 test('stale C10 request is canonicalized to A01 and cannot be overwritten',async()=>{
  await db.query("INSERT INTO yard_gate_out_requests VALUES($1,'BK-PICKUP','CMAU4012046',1,'IN_PROGRESS','C10','06','04','1','C10.06.04.1',now())",[request]);
  await db.query("UPDATE yard_gate_out_requests SET yard_slot='C10.06.04.1'");
  expect((await db.query('SELECT yard_slot,yard_block FROM yard_gate_out_requests')).rows[0]).toEqual({yard_slot:'A01.02.02.2',yard_block:'A01'});
 });
 test('manifest normalizes matching operational rows, keeps original plan and does not touch another container',async()=>{
  const payload={direction:'IMPORT',generatedBookings:[{id:'BK-PICKUP',containerId:'CMAU4012046',yardSlot:'C10.06.04.1',autoYardSlot:{coordinate:'C10.06.04.1'}}],bills:[{containers:[{containerNumber:'CMAU4012046',reservedSlot:'C10.06.04.1'},{containerNumber:'OTHER',reservedSlot:'C10.06.05.1'}]}]};
  await db.query('INSERT INTO shipping_manifests VALUES($1,$2,1)',[manifest,payload]);
  const m=(await db.query('SELECT payload FROM shipping_manifests')).rows[0].payload;
  expect(m.generatedBookings[0].yardSlot).toBe('A01.02.02.2');expect(m.generatedBookings[0].plannedYardSlot).toBe('C10.06.04.1');
  expect(m.bills[0].containers.map(x=>x.reservedSlot)).toEqual(['A01.02.02.2','C10.06.05.1']);
 });
 test('real relocation automatically refreshes unfinished request, trip and manifest',async()=>{
  const slot=randomUUID();await db.query('INSERT INTO yard_slots VALUES($1,$2,6,3,1)',[slot,bl]);
  await db.query('UPDATE container_positions SET slot_id=$1',[slot]);
  expect((await db.query('SELECT yard_slot FROM yard_gate_out_requests')).rows[0].yard_slot).toBe('A01.06.03.1');
  expect((await db.query('SELECT yard_slot FROM transport_trips')).rows[0].yard_slot).toBe('A01.06.03.1');
  expect((await db.query("SELECT payload#>>'{generatedBookings,0,yardSlot}' location FROM shipping_manifests")).rows[0].location).toBe('A01.06.03.1');
 });
 test('issued/completed request location remains historical',async()=>{
  await db.query("UPDATE yard_gate_out_requests SET flow_step=4,status='READY_FOR_GATE_OUT'");
  await db.query('UPDATE container_positions SET slot_id=$1',[s]);
  expect((await db.query('SELECT yard_slot FROM yard_gate_out_requests')).rows[0].yard_slot).toBe('A01.06.03.1');
 });
 test('missing exact active stay is rejected instead of using supplied coordinates',async()=>{
  await db.query("UPDATE container_visits SET visit_status='completed'");
  await expect(db.query("INSERT INTO yard_gate_out_requests VALUES($1,'BK-PICKUP','CMAU4012046',0,'PENDING','C10','06','04','1','C10.06.04.1',now())",[randomUUID()])).rejects.toThrow('Không xác định duy nhất');
 });
 test('unbooked Pickup plans use one active physical stay; an existing booking never falls back to another stay',async()=>{
  await db.query("UPDATE container_visits SET visit_status='active'");
  const payload={direction:'IMPORT',generatedBookings:[{id:'BK-NOT-CREATED',operation:'Pickup',containerId:'CMAU4012046',yardSlot:'C10.06.04.1'}]};
  const normalized=(await db.query('SELECT canonical_pickup_manifest($1::jsonb) m',[JSON.stringify(payload)])).rows[0].m;
  expect(normalized.generatedBookings[0].yardSlot).toBe('A01.02.02.2');
  await db.query("UPDATE container_visits SET visit_status='completed'");
  const other=randomUUID();await db.query("INSERT INTO container_visits VALUES($1,$2,'active')",[other,c]);
  payload.generatedBookings[0].id='BK-PICKUP';
  const guarded=(await db.query('SELECT canonical_pickup_manifest($1::jsonb) m',[JSON.stringify(payload)])).rows[0].m;
  expect(guarded.generatedBookings[0].yardSlot).toBe('C10.06.04.1');
 });
});
