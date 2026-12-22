import 'dotenv/config';
import pool from '../../infrastructure/database/db';
import { PoolClient } from 'pg';
import { randomUUID } from 'crypto';
import { TerminalAction, TerminalOperationsService } from './terminal.service';
// Opt-in SQL integration test. Every business table is shadowed by a connection-local TEMP table.
// It never inserts/updates/deletes shared business rows, and the connection drops its fixtures on exit.
const integration = process.env.RUN_TERMINAL_DB_TESTS === '1' ? describe : describe.skip;
integration('Terminal actions against PostgreSQL temporary fixtures', () => {
  let client: PoolClient;
  let service: TerminalOperationsService;
  const actor=randomUUID(),voyage=randomUUID(),booking=randomUUID(),doc='test-terminal-voyage';
  const ids=[randomUUID(),randomUUID(),randomUUID()], physical=ids.map(()=>randomUUID()), visits=ids.map(()=>randomUUID()), positions=ids.map(()=>randomUUID()),slots=ids.map(()=>randomUUID());
  const historicalVisit=randomUUID(),historicalPosition=randomUUID(),futureVisit=randomUUID();
  const key=`export:${voyage}`;
  const action=(type: TerminalAction['action'],version: number, containerIds: string[]=[],reason=''): TerminalAction => ({requestId:randomUUID(),callKey:key,expectedVersion:version,action:type,containerIds,reason});
  beforeAll(async()=>{
    const url=new URL(process.env.DATABASE_URL!);
    if(url.hostname!=='127.0.0.1'||url.pathname!=='/nexusport_departure_check')throw Error('Dedicated local departure database required');
    client=await pool.connect();
    await client.query(`
      CREATE TEMP TABLE users(id uuid PRIMARY KEY,username text,role text,is_active boolean);
      CREATE TEMP TABLE export_voyages(id uuid PRIMARY KEY,vessel_name text,voyage_number text,etd timestamptz,eta timestamptz,status text,version int DEFAULT 1,departed_at timestamptz);
      CREATE TEMP TABLE shipping_line_documents(doc_key text,kind text,data jsonb,seq serial,updated_at timestamptz);
      CREATE TEMP TABLE shipping_manifests(id uuid PRIMARY KEY,payload jsonb,revision int DEFAULT 1,created_at timestamptz DEFAULT now());
      CREATE TEMP TABLE terminal_vessel_calls(LIKE public.terminal_vessel_calls INCLUDING ALL);
      CREATE TEMP TABLE terminal_vessel_events(LIKE public.terminal_vessel_events INCLUDING ALL);
      CREATE TEMP TABLE export_bookings(id uuid PRIMARY KEY,voyage_id uuid,booking_no text,status text,port_status text,version int DEFAULT 1,updated_at timestamptz);
      CREATE TEMP TABLE containers(id uuid PRIMARY KEY,status public.container_status,left_at timestamptz,updated_at timestamptz);
      CREATE TEMP TABLE export_booking_containers(id uuid PRIMARY KEY,export_booking_id uuid,container_id uuid,declaration_id uuid,container_no text,type_code text,seal_number text,vgm_kg numeric,customs_cleared boolean,status text CHECK(status IN ('Expected','GateIn','Loaded','Excluded','Rolled')),active boolean,gate_in_at timestamptz,loaded_at timestamptz,exclusion_reason text);
      CREATE TEMP TABLE export_gate_links(gate_booking_id uuid,export_container_id uuid);
      CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,declaration_id uuid,container_visit_id uuid);
      CREATE TEMP TABLE container_visits(id uuid PRIMARY KEY,container_id uuid,visit_status text,started_at timestamptz DEFAULT now(),completed_at timestamptz,updated_at timestamptz);
      CREATE TEMP TABLE container_positions(id uuid PRIMARY KEY,container_id uuid,slot_id uuid,is_current boolean,placed_at timestamptz,removed_at timestamptz);
      CREATE TEMP TABLE yard_blocks(id uuid PRIMARY KEY,code text);
      CREATE TEMP TABLE yard_slots(id uuid PRIMARY KEY,block_id uuid,bay int,row_no int,tier int,module_start int,module_span int,status public.yard_slot_status);
      CREATE TEMP TABLE yard_slot_reservations(id uuid DEFAULT gen_random_uuid(),container_id uuid,slot_id uuid,reserved_from timestamptz,reserved_to timestamptz);
      CREATE TEMP TABLE persistent_yard_reservations(container_no text,block_code text,bay int,row_no int,tier int);
      CREATE TEMP TABLE yard_tasks(container_visit_id uuid,"Status" text,"UpdatedAt" timestamptz);
      CREATE TEMP TABLE export_source_reservations(export_booking_id uuid,container_id uuid,active boolean);
      CREATE TEMP TABLE export_history(id uuid PRIMARY KEY,export_booking_id uuid,voyage_id uuid,event text,actor_id uuid,description text);
      CREATE TEMP TABLE export_outbox(id uuid PRIMARY KEY,export_booking_id uuid,voyage_id uuid,version int,event text,payload jsonb,delivered_at timestamptz);
    `);
    await client.query(`ALTER TABLE export_bookings ADD COLUMN carrier_id uuid DEFAULT gen_random_uuid();
      ALTER TABLE export_booking_containers ADD COLUMN departure_outcome text,ADD COLUMN departure_recorded_at timestamptz;
      CREATE TEMP TABLE terminal_departure_outcomes(LIKE public.terminal_departure_outcomes INCLUDING ALL);
      CREATE TEMP TABLE terminal_departure_fee_obligations(LIKE public.terminal_departure_fee_obligations INCLUDING ALL);
      CREATE TEMP TABLE terminal_departure_manifests(LIKE public.terminal_departure_manifests INCLUDING ALL);
      CREATE TEMP TABLE export_transport_links(LIKE public.export_transport_links INCLUDING ALL);
      CREATE TEMP TABLE gate_transactions(LIKE public.gate_transactions INCLUDING ALL);
      CREATE TEMP TABLE bookings(LIKE public.bookings INCLUDING ALL);
      CREATE TEMP TABLE transport_trips(LIKE public.transport_trips INCLUDING ALL);
      CREATE TEMP TABLE gate_entry_orders(LIKE public.gate_entry_orders INCLUDING ALL);
      CREATE TEMP TABLE booking_dispatch_state(LIKE public.booking_dispatch_state INCLUDING ALL);
      CREATE TEMP TABLE eport_service_registrations(LIKE public.eport_service_registrations INCLUDING ALL);
      CREATE TEMP TABLE eport_service_bills(LIKE public.eport_service_bills INCLUDING ALL);
      CREATE TEMP TABLE eport_service_order_states(LIKE public.eport_service_order_states INCLUDING ALL);
      CREATE TEMP TABLE cargo_notifications(LIKE public.cargo_notifications INCLUDING ALL);
      CREATE TEMP TABLE carrier_users(LIKE public.carrier_users INCLUDING ALL);`);
    // Assert all tables used by the service resolve to this session's temp namespace.
    const shadowed=(await client.query("SELECT count(*)::int AS n FROM pg_class WHERE relnamespace=pg_my_temp_schema() AND relkind='r'")).rows[0].n;
    expect(shadowed).toBe(35);
    await client.query('INSERT INTO users VALUES($1,$2,$3,true)',[actor,'terminal-test','Dispatcher']);
    await client.query("INSERT INTO export_voyages(id,vessel_name,voyage_number,etd,eta,status) VALUES($1,'TEST VESSEL','TEST-026E',now(),now()+interval '2 days','Scheduled')",[voyage]);
    await client.query("INSERT INTO shipping_line_documents(doc_key,kind,data) VALUES($1,'VOYAGE',$2)",[doc,{vesselName:'TEST VESSEL',voyageNumber:'TEST-026E',eta:new Date().toISOString(),status:'SCHEDULED'}]);
    await client.query("INSERT INTO export_bookings(id,voyage_id,booking_no,status,port_status) VALUES($1,$2,'TEST-BK','GateIn','Accepted')",[booking,voyage]);
    const block=randomUUID();await client.query("INSERT INTO yard_blocks VALUES($1,'A01')",[block]);
    for(let i=0;i<ids.length;i++){
      const declaration=randomUUID(),gateBooking=randomUUID();
      await client.query("INSERT INTO containers(id,status) VALUES($1,'in_yard')",[physical[i]]);
      await client.query("INSERT INTO export_booking_containers(id,export_booking_id,container_id,declaration_id,container_no,type_code,seal_number,vgm_kg,customs_cleared,status,active,gate_in_at) VALUES($1,$2,$3,$4,$5,'40HC','SEAL-1',22000,$6,'GateIn',true,now()-interval '1 hour')",[ids[i],booking,physical[i],declaration,`TEST000000${i}`,i!==1]);
      await client.query('INSERT INTO export_gate_links VALUES($1,$2)',[gateBooking,ids[i]]);
      await client.query('INSERT INTO booking_containers VALUES($1,$2,$3,$4)',[gateBooking,physical[i],declaration,visits[i]]);
      await client.query("INSERT INTO container_visits(id,container_id,visit_status) VALUES($1,$2,'active')",[visits[i],physical[i]]);
      await client.query("INSERT INTO yard_slots VALUES($1,$2,$3,1,1,$3,1,'occupied')",[slots[i],block,i+1]);
      await client.query("INSERT INTO container_positions VALUES($1,$2,$3,true,now()-interval '30 minutes',NULL)",[positions[i],physical[i],slots[i]]);
      await client.query("INSERT INTO yard_slot_reservations(container_id,slot_id,reserved_from) VALUES($1,$2,now()-interval '1 day')",[physical[i],slots[i]]);
      await client.query("INSERT INTO persistent_yard_reservations VALUES($1,'A01',$2,1,1)",[`TEST000000${i}`,i+1]);
      await client.query("INSERT INTO yard_tasks VALUES($1,'In_Progress',now())",[visits[i]]);
      await client.query('INSERT INTO export_source_reservations VALUES($1,$2,true)',[booking,physical[i]]);
    }
    await client.query("INSERT INTO container_visits(id,container_id,visit_status,completed_at) VALUES($1,$2,'completed',now()-interval '10 days'),($3,$2,'planned',NULL)",[historicalVisit,physical[0],futureVisit]);
    await client.query("INSERT INTO container_positions VALUES($1,$2,$3,false,now()-interval '12 days',now()-interval '10 days')",[historicalPosition,physical[0],slots[0]]);
    service=new TerminalOperationsService(async()=>({query:client.query.bind(client),release:()=>{}} as unknown as PoolClient));
  },60000);
  afterAll(async()=>{ if(client){await client.query('DISCARD TEMP');client.release()} await pool.end() });
  it('performs arrival, atomic loading, explicit unloaded reconciliation, replay and departure with real SQL',async()=>{
    expect((await service.getCall(key)).counts).toMatchObject({exports:3,ready:0});
    await service.act(action('arrive',0),actor);
    expect((await service.getCall(key)).counts.ready).toBe(2);
    await expect(service.act(action('load',1,[ids[0],ids[1]]),actor)).rejects.toThrow('thông quan');
    expect((await client.query('SELECT count(*)::int AS n FROM container_positions WHERE is_current')).rows[0].n).toBe(3);
    await expect(service.act(action('load',1,[randomUUID()]),actor)).rejects.toThrow('không thuộc chuyến');
    const load=action('load',1,[ids[0],ids[2]]);
    const loaded=await service.act(load,actor);
    expect(loaded.call.counts).toMatchObject({loaded:2,ready:0,exports:3});
    expect(await service.act(load,actor)).toEqual(JSON.parse(JSON.stringify(loaded)));
    await expect(service.act({...load,reason:'different payload'},actor)).rejects.toThrow('nội dung khác');
    await expect(service.act(action('exclude',1,[ids[1]],'Chưa thông quan'),actor)).rejects.toThrow('đã được bỏ');
    await expect(service.act(action('depart',2),actor)).rejects.toThrow('1/3');
    expect((await client.query('SELECT visit_status FROM container_visits WHERE id=$1',[visits[0]])).rows[0].visit_status).toBe('completed');
    expect((await client.query('SELECT visit_status FROM container_visits WHERE id=$1',[futureVisit])).rows[0].visit_status).toBe('planned');
    expect((await client.query('SELECT removed_at<now()-interval \'1 day\' AS untouched FROM container_positions WHERE id=$1',[historicalPosition])).rows[0].untouched).toBe(true);
    expect((await client.query('SELECT count(*)::int AS n FROM persistent_yard_reservations')).rows[0].n).toBe(1);

    expect((await client.query('SELECT visit_status FROM container_visits WHERE id=$1',[visits[1]])).rows[0].visit_status).toBe('active');
    expect((await client.query('SELECT status FROM containers WHERE id=$1',[physical[1]])).rows[0].status).toBe('in_yard');
    expect((await client.query('SELECT is_current FROM container_positions WHERE id=$1',[positions[1]])).rows[0].is_current).toBe(true);
    const departure=await service.act({...action('depart',2),departureAcknowledgement:{total:3,loaded:2,unloaded:1,noArrival:0,retained:1}},actor);
    expect(departure.call).toMatchObject({departed:true,counts:{loaded:2,excluded:1}});
    expect(departure.call.exports.filter((c:any)=>c.loadingStatus==='DEPARTED')).toHaveLength(2);
    expect((await client.query('SELECT status FROM export_voyages WHERE id=$1',[voyage])).rows[0].status).toBe('Departed');
    expect((await client.query('SELECT status FROM export_bookings WHERE id=$1',[booking])).rows[0].status).toBe('Loaded');
    await expect(service.act(action('load',3,[ids[1]]),actor)).rejects.toThrow('rời cảng');
    expect((await service.getCall(key)).history).toHaveLength(3);
    expect((await client.query("SELECT count(*)::int AS n FROM export_history WHERE event='Loaded'")).rows[0].n).toBe(2);
    await client.query('INSERT INTO shipping_manifests(id,payload) VALUES($1,$2)',[randomUUID(),{
      vesselName:'TEST VESSEL',voyageNumber:'TEST-026E',direction:'IMPORT',status:'ARCHIVED',sentToPortAt:new Date().toISOString(),
      containers:[{containerNumber:'IMPORT-HISTORY',dischargeStatus:'IN_YARD'}],
    }]);
    const historical=await service.getCall(key);
    expect(historical.departed).toBe(true);
    expect(historical.exports).toHaveLength(3);
    expect(historical.imports.map((c:any)=>c.containerNumber)).toEqual(['IMPORT-HISTORY']);
    expect(historical.importManifestIds).toHaveLength(1);
  },180000);
  it('blocks the sixth arrival and frees capacity after an import-only manual departure',async()=>{
    for (let i=0;i<6;i++) {
      await client.query("INSERT INTO shipping_line_documents(doc_key,kind,data) VALUES($1,'VOYAGE',$2)",[`capacity-${i}`,{
        vesselName:`CAPACITY SHIP ${i}`,voyageNumber:'CAP-01',eta:'2026-01-01T01:00:00Z',status:i<5?'OPERATING':'SCHEDULED',
      }]);
    }
    const manifest=randomUUID();
    await client.query('INSERT INTO shipping_manifests(id,payload) VALUES($1,$2)',[manifest,{
      vesselName:'CAPACITY SHIP 0',voyageNumber:'CAP-01',direction:'IMPORT',status:'PORT_APPROVED',
      containers:[{containerNumber:'CAPACITY-IMPORT',dischargeStatus:'PENDING'}],
    }]);
    const arrival = {...action('arrive',0),callKey:'voyage:capacity-5'};
    const departure = {...action('depart',0),callKey:'voyage:capacity-0'};
    expect((await service.getOverview('2026-12-21')).berths).toMatchObject({occupied:5,available:0});
    await expect(service.act(arrival,actor)).rejects.toThrow('Đã đủ 5 tàu');
    await expect(service.act(departure,actor)).rejects.toThrow('chưa hoàn tất dỡ');
    await client.query(`UPDATE shipping_manifests SET payload=jsonb_set(payload,'{containers,0,dischargeStatus}','"IN_YARD"') WHERE id=$1`,[manifest]);
    const result=await service.act(departure,actor);
    expect(result.call).toMatchObject({departed:true,counts:{exports:0,inYard:1}});
    expect((await service.act(arrival,actor)).call.arrived).toBe(true);
    expect((await service.getOverview('2026-12-21')).berths).toMatchObject({occupied:5,available:0});
  },60000);
});
