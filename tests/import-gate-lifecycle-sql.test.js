'use strict';
process.env.DB_POOL_MAX='1';
jest.mock('../src/config/socket',()=>({emitTripStatusUpdated:jest.fn(),emitYardFlowStepUpdated:jest.fn(),emitContainerReadyForGateOut:jest.fn(),emitContainerGatedOut:jest.fn()}));
jest.mock('../src/modules/shipping-line/shippingLine.service',()=>({verifyEdoForGateOut:jest.fn(async()=>({canGateOut:true}))}));
jest.mock('../src/modules/yard/yard-shifting-charges',()=>({unpaidForContainer:jest.fn(async()=>({damageCount:0,shiftingCount:0}))}));
const {sequelize}=require('../src/config/database');
const {authorizeEntry,recordEntryPassage}=require('../src/modules/gate-iot/gate-entry-admission');
const {getDriverHandoverStatus}=require('../src/modules/yard/gate-out-handover-guard');
const delivery=require('../src/modules/yard/gate-out-delivery.service');
const {YardGateOutRequest}=require('../src/models/YardGateOutRequest');
const sockets=require('../src/config/socket');
const sqlSuite=process.env.RUN_ADMISSION_DB_TESTS==='1'?describe:describe.skip;
const id=n=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0');
sqlSuite('import truck entry, handover, preparation and physical exit in PostgreSQL',()=>{
 let request;
 beforeAll(async()=>{
  const url=new URL(process.env.DATABASE_URL);
  if(url.hostname!=='127.0.0.1'||!url.pathname.startsWith('/nexusport_fix_check_'))throw Error('Dedicated local database required');
  await sequelize.query(`
   CREATE TEMP TABLE bookings(id uuid PRIMARY KEY,booking_code text,booking_type text,gate_type text,status text,driver_id uuid,truck_id uuid,carrier_id uuid,
     vehicle_plate text,appointment_start timestamptz,appointment_end timestamptz,trip_status text,is_combined boolean DEFAULT false,updated_at timestamptz);
   CREATE TEMP TABLE drivers(id uuid,user_id uuid,status text,full_name text);
   CREATE TEMP TABLE trucks(id uuid,plate_number text,status text);
   CREATE TEMP TABLE gates(id uuid,code text,is_active boolean);
   CREATE TEMP TABLE gate_transactions(id uuid PRIMARY KEY,booking_id uuid,gate_id uuid,driver_id uuid,truck_id uuid,gate_type text,status text,
     plate_number_detected text,checked_at timestamptz,completed_at timestamptz,container_number text);
   CREATE TEMP TABLE gate_entry_orders(id uuid,booking_id uuid,driver_id uuid,truck_id uuid,vehicle_plate text,status text,source text,
     valid_from timestamptz,valid_until timestamptz,issued_at timestamptz,consumed_at timestamptz,acknowledged_at timestamptz,gate_transaction_id uuid);
   CREATE TEMP TABLE booking_dispatch_state(booking_id uuid,status text,hold_until timestamptz);
   CREATE TEMP TABLE audit_logs(target_id uuid,action text);
   CREATE TEMP TABLE yard_admission_control(automatic boolean);
   CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid,declaration_id uuid);
   CREATE TEMP TABLE booking_operations(booking_id uuid,container_id uuid,operation_type text);
   CREATE TEMP TABLE containers(id uuid,container_no text,status text,container_type_id uuid,seal_no text,gross_weight_kg numeric,arrived_at timestamptz,left_at timestamptz,updated_at timestamptz);
   CREATE TEMP TABLE container_visits(id uuid,container_id uuid,visit_status text,started_at timestamptz,completed_at timestamptz,updated_at timestamptz,
     source_type text,source_reference text,vessel_call_id uuid,bl_booking_no text);
   CREATE TEMP TABLE shipping_manifests(id uuid,payload jsonb);
   CREATE TEMP TABLE terminal_vessel_calls(call_key text,arrived_at timestamptz);
   CREATE TEMP TABLE shipping_line_documents(kind text,data jsonb,doc_key text);
   CREATE TEMP TABLE export_voyages(id uuid,vessel_name text,voyage_number text);
   CREATE TEMP TABLE vessel_calls(id uuid,ata timestamptz);
   CREATE TEMP TABLE container_positions(id uuid,container_id uuid,slot_id uuid,is_current boolean,placed_at timestamptz,removed_at timestamptz);
   CREATE TEMP TABLE yard_blocks(id uuid,code text);
   CREATE TEMP TABLE yard_slots(id uuid,block_id uuid,bay integer,row_no integer,tier integer,status text);
   CREATE TEMP TABLE yard_slot_reservations(container_id uuid,slot_id uuid,reserved_from timestamptz,reserved_to timestamptz);
   CREATE TEMP TABLE persistent_yard_reservations(container_no text,status text);
   CREATE TEMP TABLE driver_booking_notifications(id uuid DEFAULT gen_random_uuid(),user_id uuid,booking_id uuid,event_key text UNIQUE,title text,message text);
   CREATE TEMP TABLE driver_route_progress(gate_transaction_id uuid,container_id uuid,arrived_at timestamptz);
   CREATE TEMP TABLE container_confirmation_audits(booking_id uuid,container_id uuid,confirmed_at timestamptz);
   CREATE TEMP TABLE yard_tasks(booking_id uuid,"ContainerNo" text,"Status" text,"UpdatedAt" timestamptz,"IsDeleted" boolean);
   CREATE TEMP TABLE transport_trips(id uuid,status text,driver_id uuid,trip_code text,booking_code text,container_no text,booking_id uuid,created_at timestamptz,
     gate_in_at timestamptz,gate_out_at timestamptz,completed_at timestamptz,arrived_at_yard_at timestamptz,container_delivered_at timestamptz,
     gate_out_code text,eir_no text,updated_at timestamptz);
   CREATE TEMP TABLE transport_trip_history(id uuid,trip_id uuid,from_status text,to_status text,changed_by uuid,note text,changed_at timestamptz);
   CREATE TEMP TABLE carriers(id uuid,company_name text);
   CREATE TEMP TABLE container_declarations(id uuid,customer_name text,load_status text,cargo_type public.cargo_type,gross_weight_kg numeric,required_power_kw numeric,seal_number text,carrier_id uuid);
   CREATE TEMP TABLE container_types(id uuid,code text,description text,size public.container_size);
   CREATE TEMP TABLE eir_transactions(LIKE public.eir_transactions INCLUDING ALL);
   CREATE TEMP TABLE eir_seals(LIKE public.eir_seals INCLUDING ALL);
   CREATE TEMP TABLE yard_gate_out_requests(LIKE public.yard_gate_out_requests INCLUDING ALL);
   CREATE TRIGGER pickup_guard BEFORE INSERT OR UPDATE ON gate_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_pickup_yard_admission();
   CREATE TRIGGER finish_pickup AFTER INSERT OR UPDATE ON gate_transactions FOR EACH ROW EXECUTE FUNCTION public.yard_finish_pickup();
   CREATE TRIGGER sync_trip AFTER INSERT OR UPDATE OF status ON gate_transactions FOR EACH ROW EXECUTE FUNCTION public.sync_trip_on_gate_passage();
   CREATE TRIGGER snapshot_visit AFTER UPDATE ON container_visits FOR EACH ROW EXECUTE FUNCTION public.yard_snapshot_visit();
   INSERT INTO drivers VALUES('${id(2)}','${id(3)}','active','Test Driver');
   INSERT INTO trucks VALUES('${id(4)}','43C-123.45','active');
   INSERT INTO gates VALUES('${id(5)}','GATE-01',true),('${id(6)}','GATE-02',true);
   INSERT INTO bookings VALUES('${id(1)}','BK-IMPORT-LIFECYCLE','pickup','GateOut','ready','${id(2)}','${id(4)}','${id(16)}','43C-123.45',now()-interval '1 hour',now()+interval '1 hour',NULL,false,now());
   INSERT INTO gate_entry_orders VALUES('${id(7)}','${id(1)}','${id(2)}','${id(4)}','43C12345','active','dispatch',now()-interval '1 minute',now()+interval '15 minutes',now(),NULL,now(),NULL);
   INSERT INTO booking_dispatch_state VALUES('${id(1)}','acknowledged',NULL);
   INSERT INTO yard_admission_control VALUES(true);
   INSERT INTO containers(id,container_no,status,container_type_id) VALUES('${id(8)}','CMAU4012030','in_yard','${id(17)}');
   INSERT INTO container_visits VALUES('${id(9)}','${id(8)}','active',now()-interval '2 days',NULL,now(),'port_vessel',NULL,NULL,'BL-IMPORT');
   INSERT INTO container_visits VALUES('${id(19)}','${id(8)}','planned',NULL,NULL,now(),'port_vessel',NULL,NULL,'BL-FUTURE');
   INSERT INTO booking_containers VALUES('${id(1)}','${id(8)}','${id(9)}','${id(18)}');
   INSERT INTO shipping_manifests VALUES('${id(10)}','{"direction":"IMPORT","vesselName":"SHIP","voyageNumber":"V1","bills":[{"blNumber":"BL-IMPORT","containers":[{"containerNumber":"CMAU4012030","dischargeStatus":"IN_YARD"}]}]}'::jsonb);
   INSERT INTO terminal_vessel_calls VALUES('manifest:${id(10)}',now()-interval '3 days');
   INSERT INTO yard_blocks VALUES('${id(11)}','C10');
   INSERT INTO yard_slots VALUES('${id(12)}','${id(11)}',2,6,1,'occupied');
   INSERT INTO container_positions VALUES('${id(13)}','${id(8)}','${id(12)}',true,now()-interval '1 day',NULL);
   INSERT INTO yard_slot_reservations VALUES('${id(8)}','${id(12)}',now()-interval '1 day',NULL),('${id(8)}','${id(12)}',now()+interval '3 days',NULL);
   INSERT INTO persistent_yard_reservations VALUES('CMAU4012030','occupied');
   INSERT INTO transport_trips(id,status,driver_id,booking_id,created_at,booking_code,container_no) VALUES('${id(14)}','Acknowledged','${id(3)}','${id(1)}',now(),'BK-IMPORT-LIFECYCLE','CMAU4012030');
   INSERT INTO yard_tasks VALUES('${id(1)}','CMAU4012030','Assigned',now(),false),('${id(20)}','CMAU4012030','Assigned',now(),false);
   INSERT INTO carriers VALUES('${id(16)}','Test Importer');
   INSERT INTO container_types VALUES('${id(17)}','40HC','High cube','ft40');
   INSERT INTO container_declarations VALUES('${id(18)}','Test Importer','full','general',18000,NULL,'REAL-SEAL','${id(16)}');
  `);
  request=await YardGateOutRequest.create({container_id:'CMAU4012030',container_type:'40HC',seal_number:'REAL-SEAL',driver_name:'Test Driver',truck_plate:'43C-123.45',
    booking_code:'BK-IMPORT-LIFECYCLE',carrier_name:'Test Importer',yard_slot:'C10.02.06.1',status:'IN_PROGRESS',flow_step:3});
 },30000);
 afterAll(async()=>{await sequelize.close();});
 test('pickup GateOut booking enters empty, hands over, prepares and exits once without touching a future stay/task',async()=>{
  try {
  const permit=await authorizeEntry(id(3),{vehiclePlate:'43C-123.45',bookingCode:'BK-IMPORT-LIFECYCLE',gateCode:'GATE-01'});
  expect(permit.orderId).toBe(id(7));
  const entry=await recordEntryPassage({bookingId:id(1),driverUserId:id(3),source:'driver'});
  expect((await getDriverHandoverStatus('CMAU4012030','BK-IMPORT-LIFECYCLE')).ready).toBe(false);
  await sequelize.query(`INSERT INTO driver_route_progress VALUES('${entry.gateTransactionId}','${id(8)}',now())`);
  expect((await getDriverHandoverStatus('CMAU4012030','BK-IMPORT-LIFECYCLE')).ready).toBe(true);
  await expect(delivery.issueGateOutEir({yardRequestId:request.id,sealNumber:'WRONG',truckPlate:'43C-123.45'})).rejects.toThrow('seal');
  await sequelize.query(`CREATE FUNCTION pg_temp.reject_eir() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Injected EIR failure'; END $$;
    CREATE TRIGGER reject_eir BEFORE INSERT ON eir_transactions FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_eir();`);
  await expect(delivery.issueGateOutEir({yardRequestId:request.id,sealNumber:'REAL-SEAL',truckPlate:'43C-123.45'})).rejects.toThrow('Injected EIR failure');
  await request.reload();expect(request.flow_step).toBe(3);expect(request.status).toBe('IN_PROGRESS');
  await sequelize.query('DROP TRIGGER reject_eir ON eir_transactions');
  const issued=await delivery.issueGateOutEir({yardRequestId:request.id,sealNumber:'REAL-SEAL',truckPlate:'43C-123.45'});
  expect(issued.eir.grossWeightKg).toBe(18000);
  const [inspection]=await sequelize.query("SELECT container_visit_id,gross_weight_kg,check_out_at FROM eir_transactions WHERE source_system='yard_inspection'");
  expect(inspection).toHaveLength(1);expect(inspection[0].container_visit_id).toBe(id(9));expect(Number(inspection[0].gross_weight_kg)).toBe(18000);expect(inspection[0].check_out_at).toBeNull();
  await sequelize.query(`CREATE FUNCTION pg_temp.reject_preparation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Injected preparation failure'; END $$;
    CREATE TRIGGER reject_preparation BEFORE UPDATE ON bookings FOR EACH ROW WHEN (NEW.trip_status='Container Delivered') EXECUTE FUNCTION pg_temp.reject_preparation();`);
  const warning=jest.spyOn(console,'warn').mockImplementation(()=>{});
  await expect(delivery.confirmGateOutExit({yardRequestId:request.id,gateId:id(6),userId:id(3)})).rejects.toThrow('Injected preparation failure');
  warning.mockRestore();
  await request.reload();expect(request.status).toBe('READY_FOR_GATE_OUT');
  const [positions]=await sequelize.query('SELECT is_current FROM container_positions');expect(positions[0].is_current).toBe(true);
  await sequelize.query('DROP TRIGGER reject_preparation ON bookings');
  const result=await delivery.confirmGateOutExit({yardRequestId:request.id,gateId:id(6),userId:id(3),eirReferenceNo:'TEST-EIR'});
  expect(result.data).toMatchObject({passageConfirmed:false,gatedOutAt:null,status:'READY_FOR_GATE_OUT'});
  expect(result.data.invoice).toBeUndefined();
  expect(sockets.emitContainerGatedOut).not.toHaveBeenCalled();
  const replay=await delivery.confirmGateOutExit({yardRequestId:request.id,gateId:id(6),userId:id(3)});
  expect(replay.data.containerStaysInYard).toBe(false);
  let [trips]=await sequelize.query('SELECT status FROM transport_trips');expect(trips[0].status).toBe('Container Delivered');
  const [futureTask]=await sequelize.query(`SELECT "Status" FROM yard_tasks WHERE booking_id='${id(20)}'`);expect(futureTask[0].Status).toBe('Assigned');
  const [futureReservation]=await sequelize.query('SELECT reserved_to FROM yard_slot_reservations WHERE reserved_from>now()');expect(futureReservation[0].reserved_to).toBeNull();
  const exitId=id(21);
  await sequelize.query(`INSERT INTO gate_transactions(id,booking_id,gate_type,status,checked_at,completed_at) VALUES('${exitId}','${id(1)}','gate_out','completed',now(),now())`);
  await sequelize.query(`UPDATE gate_transactions SET status='completed' WHERE id='${exitId}'`);
  [trips]=await sequelize.query('SELECT status,completed_at FROM transport_trips');expect(trips[0].status).toBe('Completed');expect(trips[0].completed_at).toBeTruthy();
  const [visits]=await sequelize.query('SELECT id,visit_status FROM container_visits ORDER BY id');
  expect(visits.find(v=>v.id===id(9)).visit_status).toBe('completed');expect(visits.find(v=>v.id===id(19)).visit_status).toBe('planned');
  const [receipts]=await sequelize.query("SELECT check_out_at FROM eir_transactions WHERE source_system='nexusport_yard'");expect(receipts).toHaveLength(1);expect(receipts[0].check_out_at).toBeTruthy();
  } catch(error) { console.error(error.parent?.message || error.message); throw error; }
 },30000);
});
