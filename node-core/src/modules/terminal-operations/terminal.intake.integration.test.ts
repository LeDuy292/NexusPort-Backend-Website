import 'dotenv/config';
import pool from '../../infrastructure/database/db';
import { PoolClient } from 'pg';
import { randomUUID } from 'crypto';

// All writes resolve to connection-local fixtures, including writes from the
// installed migration function. No shared business records are modified.
const integration = process.env.RUN_TERMINAL_DB_TESTS === '1' ? describe : describe.skip;
integration('Export intake reconciliation with physical evidence', () => {
  let client: PoolClient;
  const e=randomUUID(),b=randomUUID(),v=randomUUID(),c=randomUUID(),g=randomUUID(),visit=randomUUID(),d=randomUUID();
  beforeAll(async()=>{
    client=await pool.connect();
    await client.query(`
      CREATE TEMP TABLE export_bookings(id uuid PRIMARY KEY,voyage_id uuid,status text,port_status text,version int,created_at timestamptz,updated_at timestamptz);
      CREATE TEMP TABLE export_booking_containers(id uuid PRIMARY KEY,export_booking_id uuid,container_id uuid,declaration_id uuid,container_no text,status text,active bool,seal_number text,vgm_kg numeric,cargo_type text,gate_in_at timestamptz,customs_cleared bool);
      CREATE TEMP TABLE export_voyages(id uuid PRIMARY KEY,status text,departed_at timestamptz);
      CREATE TEMP TABLE containers(id uuid PRIMARY KEY,status text);
      CREATE TEMP TABLE container_visits(id uuid PRIMARY KEY,container_id uuid,declaration_id uuid,visit_status text);
      CREATE TEMP TABLE container_declarations(id uuid PRIMARY KEY,container_id uuid,seal_number text,gross_weight_kg numeric,cargo_type public.cargo_type,load_status text);
      CREATE TEMP TABLE bookings(id uuid PRIMARY KEY,booking_type text,status text);
      CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,declaration_id uuid,container_visit_id uuid);
      CREATE TEMP TABLE gate_transactions(id uuid PRIMARY KEY,booking_id uuid,gate_type text,status text,container_number text,actual_seal_number text,completed_at timestamptz);
      CREATE TEMP TABLE export_gate_links(gate_booking_id uuid PRIMARY KEY,export_booking_id uuid,export_container_id uuid);
      CREATE TEMP TABLE export_history(id uuid,export_booking_id uuid,voyage_id uuid,event text,actor_id uuid,description text);
      CREATE TEMP TABLE export_outbox(id uuid,export_booking_id uuid,voyage_id uuid,version int,event text,payload jsonb,delivered_at timestamptz);
      CREATE TEMP TABLE container_positions(id uuid,container_id uuid,is_current bool);
      CREATE TEMP TABLE terminal_vessel_events(LIKE public.terminal_vessel_events INCLUDING ALL);
    `);
    expect((await client.query("SELECT count(*)::int n FROM pg_class WHERE relnamespace=pg_my_temp_schema() AND relkind='r'")).rows[0].n).toBe(14);
    await client.query("INSERT INTO export_voyages VALUES($1,'Scheduled',NULL)",[v]);
    await client.query("INSERT INTO export_bookings VALUES($1,$2,'ContainersDeclared','Accepted',1,now()-interval '2 days',now())",[b,v]);
    // Different immutable declarations: reconciliation links them, never replaces either.
    await client.query("INSERT INTO export_booking_containers VALUES($1,$2,$3,$4,'TEST5303011','Expected',true,'SEAL1',36000,'general',NULL,false)",[e,b,c,randomUUID()]);
    await client.query("INSERT INTO containers VALUES($1,'in_yard')",[c]);
    await client.query("INSERT INTO container_visits VALUES($1,$2,$3,'active')",[visit,c,d]);
    await client.query("INSERT INTO container_declarations VALUES($1,$2,'SEAL1',36000,'general','full')",[d,c]);
    await client.query("INSERT INTO bookings VALUES($1,'dropoff','completed')",[g]);
    await client.query('INSERT INTO booking_containers VALUES($1,$2,$3,$4)',[g,c,d,visit]);
    await client.query("INSERT INTO gate_transactions VALUES($1,$2,'gate_in','completed','TEST5303011',NULL,now()-interval '1 day')",[randomUUID(),g]);
  },60000);
  afterAll(async()=>{if(client){await client.query('DISCARD TEMP');client.release()}await pool.end()});
  it('rejects a reservation without Gate In and mismatching cargo snapshots',async()=>{
    await client.query("UPDATE gate_transactions SET status='pending'");
    await expect(client.query('SELECT reconcile_export_intake($1,NULL)',[e])).rejects.toThrow('Không tìm thấy duy nhất');
    await client.query("UPDATE gate_transactions SET status='completed'; UPDATE container_declarations SET seal_number='WRONG'");
    await expect(client.query('SELECT reconcile_export_intake($1,NULL)',[e])).rejects.toThrow('Không tìm thấy duy nhất');
    await client.query("UPDATE container_declarations SET seal_number='SEAL1'");
    expect((await client.query('SELECT count(*)::int n FROM export_gate_links')).rows[0].n).toBe(0);
  });
  it('rejects multiple possible active receipts',async()=>{
    const other=randomUUID(),otherVisit=randomUUID();
    await client.query("INSERT INTO bookings VALUES($1,'dropoff','completed')",[other]);
    await client.query("INSERT INTO container_visits VALUES($1,$2,$3,'active')",[otherVisit,c,d]);
    await client.query('INSERT INTO booking_containers VALUES($1,$2,$3,$4)',[other,c,d,otherVisit]);
    await client.query("INSERT INTO gate_transactions VALUES($1,$2,'gate_in','completed','TEST5303011',NULL,now()-interval '1 day')",[randomUUID(),other]);
    await expect(client.query('SELECT reconcile_export_intake($1,NULL)',[e])).rejects.toThrow('Không tìm thấy duy nhất');
    await client.query("UPDATE container_visits SET visit_status='completed' WHERE id=$1",[otherVisit]);
  });
  it('syncs the actual receipt once, retaining customs and physical positions',async()=>{
    const before=(await client.query('SELECT declaration_id FROM export_booking_containers')).rows[0].declaration_id;
    await client.query('SELECT reconcile_export_intake($1,NULL)',[e]);
    await client.query('SELECT reconcile_export_intake($1,NULL)',[e]);
    expect((await client.query('SELECT status,customs_cleared,declaration_id,gate_in_at IS NOT NULL AS entered FROM export_booking_containers')).rows[0])
      .toEqual({status:'GateIn',customs_cleared:false,declaration_id:before,entered:true});
    expect((await client.query('SELECT * FROM export_gate_links')).rows).toEqual([{gate_booking_id:g,export_booking_id:b,export_container_id:e}]);
    expect((await client.query('SELECT count(*)::int n FROM export_history')).rows[0].n).toBe(1);
    expect((await client.query('SELECT count(*)::int n FROM export_outbox')).rows[0].n).toBe(1);
    expect((await client.query('SELECT count(*)::int n FROM container_positions')).rows[0].n).toBe(0);
  });
  it('links a new exact official declaration before physical gate validation',async()=>{
    const carrier=randomUUID(),nextGate=randomUUID(),nextVisit=randomUUID();
    const official=(await client.query('SELECT declaration_id FROM export_booking_containers WHERE id=$1',[e])).rows[0].declaration_id;
    await client.query('ALTER TABLE export_bookings ADD COLUMN carrier_id uuid; ALTER TABLE bookings ADD COLUMN carrier_id uuid');
    await client.query('UPDATE export_bookings SET carrier_id=$1',[carrier]);
    await client.query("UPDATE export_booking_containers SET status='Expected',gate_in_at=NULL WHERE id=$1",[e]);
    // A new test booking uses the official declaration, rather than the old copy.
    await client.query("INSERT INTO bookings VALUES($1,'dropoff','pending',$2)",[nextGate,carrier]);
    await client.query("INSERT INTO container_visits VALUES($1,$2,$3,'planned')",[nextVisit,c,official]);
    await client.query('INSERT INTO booking_containers VALUES($1,$2,$3,$4)',[nextGate,c,official,nextVisit]);
    await client.query('CREATE TRIGGER intake_test BEFORE INSERT ON gate_transactions FOR EACH ROW EXECUTE FUNCTION link_export_intake_booking()');
    await client.query("INSERT INTO gate_transactions VALUES($1,$2,'gate_in','completed','TEST5303011','SEAL1',now())",[randomUUID(),nextGate]);
    expect((await client.query('SELECT export_container_id FROM export_gate_links WHERE gate_booking_id=$1',[nextGate])).rows[0].export_container_id).toBe(e);
  });
  it('allows the receive action in the persisted replay ledger',async()=>{
    await client.query("INSERT INTO terminal_vessel_events(request_id,call_key,action,actor_id,payload,result) VALUES($1,'test','receive',$2,'{}','{}')",[randomUUID(),randomUUID()]);
    expect((await client.query("SELECT count(*)::int n FROM terminal_vessel_events WHERE action='receive'")).rows[0].n).toBe(1);
  });
});
