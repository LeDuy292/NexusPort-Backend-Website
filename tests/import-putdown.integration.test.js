'use strict';
const { randomUUID } = require('crypto');
const { Client } = require('pg');
jest.setTimeout(30000);
const suite = process.env.RUN_IMPORT_PUTDOWN_DB_TESTS === '1' ? describe : describe.skip;
suite('physical import putdown and pickup admission', () => {
  let db, ids;
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/nexusport_putdown_check')
      throw Error('Dedicated local nexusport_putdown_check database required');
    db = new Client({connectionString:url.toString(),ssl:false});
    await db.connect();
    // Every relation used by both public functions is shadowed by session-local
    // fixtures. No business table, public function, or issued EIR is modified.
  });
  afterAll(async () => { if(db) await db.end(); });
  beforeEach(async () => {
    ids = Array.from({length:7},()=>randomUUID());
    const [m,c,v,b,s,bl] = ids;
    await db.query(`BEGIN; SET LOCAL search_path=pg_temp,public;
      CREATE TEMP TABLE shipping_manifests(id uuid,payload jsonb) ON COMMIT DROP;
      CREATE TEMP TABLE containers(id uuid,container_no text,status text,updated_at timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE container_visits(id uuid DEFAULT gen_random_uuid(),visit_reference text,container_id uuid,
        visit_status text,started_at timestamptz,source_type text,source_reference text,movement_type text,data_status text,
        bl_booking_no text,load_status text,gross_weight_kg numeric,seal_number text,updated_at timestamptz,vessel_call_id uuid) ON COMMIT DROP;
      CREATE TEMP TABLE bookings(id uuid,booking_code text,booking_type text) ON COMMIT DROP;
      CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid) ON COMMIT DROP;
      CREATE TEMP TABLE terminal_vessel_calls(call_key text,arrived_at timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE shipping_line_documents(kind text,data jsonb,doc_key text) ON COMMIT DROP;
      CREATE TEMP TABLE export_voyages(id uuid,vessel_name text,voyage_number text) ON COMMIT DROP;
      CREATE TEMP TABLE vessel_calls(id uuid,ata timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE yard_blocks(id uuid,code text,is_active boolean) ON COMMIT DROP;
      CREATE TEMP TABLE yard_slots(id uuid,block_id uuid,bay int,row_no int,tier int,container_length_ft int,
        module_start int,module_span int,status text,max_weight_kg numeric,has_reefer_plug boolean) ON COMMIT DROP;
      CREATE TEMP TABLE container_positions(id uuid DEFAULT gen_random_uuid(),container_id uuid,slot_id uuid,
        placed_at timestamptz,is_current boolean,removed_at timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE yard_slot_reservations(slot_id uuid,container_id uuid,reserved_to timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE persistent_yard_reservations(block_code text,bay int,row_no int,tier int,container_no text,status text) ON COMMIT DROP;
      CREATE TEMP TABLE yard_tasks("Id" uuid,"ContainerId" uuid,container_visit_id uuid,"ContainerNo" text,
        "OperationType" text,"IsDeleted" boolean,"ToLocation" text,"CreatedAt" timestamptz) ON COMMIT DROP;`);
    const payload = {direction:'IMPORT',vesselName:'FIXTURE',voyageNumber:'V1',
      bills:[{blNumber:'FIXTURE-BL',containers:[{containerNumber:'FIXTURE0001',isoType:'20GP',grossWeightKg:3600,dischargeStatus:'PLANNED'}]}],
      generatedBookings:[{id:'BK-FIXTURE'}]};
    await db.query('INSERT INTO shipping_manifests VALUES($1,$2)',[m,payload]);
    await db.query("INSERT INTO containers VALUES($1,'FIXTURE0001','expected',now())",[c]);
    await db.query(`INSERT INTO container_visits(id,container_id,visit_status,source_type,source_reference,bl_booking_no)
      VALUES($1,$2,'planned','port_vessel',$3,'FIXTURE-BL')`,[v,c,m]);
    await db.query("INSERT INTO bookings VALUES($1,'BK-FIXTURE','pickup')",[b]);
    await db.query('INSERT INTO booking_containers VALUES($1,$2,$3)',[b,c,v]);
    await db.query("INSERT INTO terminal_vessel_calls VALUES($1,now()-interval '1 hour')",['manifest:'+m]);
    await db.query("INSERT INTO yard_blocks VALUES($1,'C10',true)",[bl]);
    await db.query("INSERT INTO yard_slots VALUES($1,$2,1,1,1,20,1,1,'empty',30000,false)",[s,bl]);
  });
  afterEach(async () => { await db.query('ROLLBACK'); });
  const putdown = () => db.query("SELECT confirm_import_putdown($1,'FIXTURE0001','C10.01.01.1') visit",[ids[0]]);
  const reason = async () => (await db.query('SELECT pickup_yard_block_reason($1) reason',[ids[3]])).rows[0].reason;
  const rejectWithoutWrites = async (pattern) => {
    await db.query('SAVEPOINT failed_putdown');
    await expect(putdown()).rejects.toThrow(pattern);
    await db.query('ROLLBACK TO SAVEPOINT failed_putdown');
    expect((await db.query('SELECT status FROM containers')).rows[0].status).toBe('expected');
    expect((await db.query('SELECT count(*)::int n FROM container_positions')).rows[0].n).toBe(0);
  };
  test('a prebooked pickup stays blocked until explicit physical putdown; retry is idempotent', async () => {
    expect(await reason()).toMatch(/Chưa xác nhận hạ bãi/);
    expect((await putdown()).rows[0].visit).toBe(ids[2]);
    await db.query(`UPDATE shipping_manifests SET payload=jsonb_set(payload,'{bills,0,containers,0,dischargeStatus}','"IN_YARD"')`);
    expect(await reason()).toBeNull();
    await putdown();
    expect((await db.query('SELECT count(*)::int n FROM container_positions')).rows[0].n).toBe(1);
    expect((await db.query('SELECT status FROM containers')).rows[0].status).toBe('in_yard');
  });
  test('missing actual slot cannot publish a successful putdown',async()=>{
    await db.query('DELETE FROM yard_slots'); await rejectWithoutWrites(/không tồn tại/);
  });
  test('wrong size and occupied slots cannot publish inventory',async()=>{
    await db.query('UPDATE yard_slots SET container_length_ft=40'); await rejectWithoutWrites(/Kích cỡ/);
    await db.query('UPDATE yard_slots SET container_length_ft=20');
    await db.query('INSERT INTO container_positions(container_id,slot_id,is_current) VALUES($1,$2,true)',[ids[6],ids[4]]);
    await db.query('SAVEPOINT occupied'); await expect(putdown()).rejects.toThrow(/đã có container/);
    await db.query('ROLLBACK TO SAVEPOINT occupied');
    expect((await db.query('SELECT status FROM containers')).rows[0].status).toBe('expected');
  });
  test('missing vessel arrival cannot publish inventory',async()=>{
    await db.query('DELETE FROM terminal_vessel_calls'); await rejectWithoutWrites(/tàu cập cảng/);
  });
  test('a different active stay is rejected instead of silently being reused',async()=>{
    await db.query("INSERT INTO container_visits(id,container_id,visit_status,source_reference) VALUES($1,$2,'active','another-manifest')",[ids[6],ids[1]]);
    await rejectWithoutWrites(/chưa khớp bản khai/);
  });
  test('only the source-bound planned stay activates even when a future stay exists',async()=>{
    await db.query("INSERT INTO container_visits(id,container_id,visit_status,source_reference) VALUES($1,$2,'planned','future-manifest')",[ids[6],ids[1]]);
    await putdown();
    expect((await db.query('SELECT visit_status FROM container_visits WHERE id=$1',[ids[6]])).rows[0].visit_status).toBe('planned');
  });
  test('a failure after placement rolls back both physical state and the manifest',async()=>{
    await db.query('SAVEPOINT tally'); await putdown();
    await db.query(`UPDATE shipping_manifests SET payload=jsonb_set(payload,'{bills,0,containers,0,dischargeStatus}','"IN_YARD"')`);
    await db.query('ROLLBACK TO SAVEPOINT tally');
    expect((await db.query('SELECT status FROM containers')).rows[0].status).toBe('expected');
    expect((await db.query('SELECT count(*)::int n FROM container_positions')).rows[0].n).toBe(0);
    expect(await reason()).toMatch(/Chưa xác nhận hạ bãi/);
  });
});
