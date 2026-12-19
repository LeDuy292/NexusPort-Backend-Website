'use strict';
const fs = require('fs');
const path = require('path');
const {Client} = require('pg');
const sqlSuite = process.env.RUN_ADMISSION_DB_TESTS === '1' ? describe : describe.skip;
sqlSuite('pickup admission checks the booked stay against PostgreSQL fixtures', () => {
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
  const payload = (vessel, bl, discharged, generated = []) => ({direction:'IMPORT',vesselName:vessel,voyageNumber:'V1',
    bills:[{blNumber:bl,containers:[{containerNumber:'CMAU4012030',dischargeStatus:discharged?'IN_YARD':'PLANNED'}]}],generatedBookings:generated});
  let db;
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || !url.pathname.startsWith('/nexusport_fix_check_')) throw Error('Dedicated local database required');
    db = new Client({connectionString:url.toString()}); await db.connect();
  });
  afterAll(async () => { if(db) await db.end(); });
  beforeEach(async () => {
    await db.query(`BEGIN;
      CREATE TEMP TABLE bookings(id uuid,booking_code text,booking_type text) ON COMMIT DROP;
      CREATE TEMP TABLE containers(id uuid,container_no text,status text) ON COMMIT DROP;
      CREATE TEMP TABLE booking_containers(booking_id uuid,container_id uuid,container_visit_id uuid) ON COMMIT DROP;
      CREATE TEMP TABLE container_visits(id uuid,container_id uuid,visit_status text,started_at timestamptz,source_type text,source_reference text,vessel_call_id uuid,bl_booking_no text) ON COMMIT DROP;
      CREATE TEMP TABLE shipping_manifests(id uuid,payload jsonb) ON COMMIT DROP;
      CREATE TEMP TABLE terminal_vessel_calls(call_key text,arrived_at timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE shipping_line_documents(kind text,data jsonb,doc_key text) ON COMMIT DROP;
      CREATE TEMP TABLE export_voyages(id uuid,vessel_name text,voyage_number text) ON COMMIT DROP;
      CREATE TEMP TABLE vessel_calls(id uuid,ata timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE container_positions(container_id uuid,slot_id uuid,is_current boolean,removed_at timestamptz,placed_at timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE yard_slots(id uuid) ON COMMIT DROP;`);
    const migration=fs.readFileSync(path.join(__dirname,'../database/migrations/20261219_088_booking_visit_admission.sql'),'utf8');
    const fn=migration.slice(migration.indexOf('CREATE OR REPLACE FUNCTION'),migration.indexOf('END $$;')+7)
      .replace('FUNCTION pickup_yard_block_reason','FUNCTION pg_temp.pickup_yard_block_reason');
    await db.query(fn);
    await db.query(`INSERT INTO bookings VALUES('${id(1)}','BK-PICKUP','pickup');
      INSERT INTO containers VALUES('${id(2)}','CMAU4012030','in_yard');
      INSERT INTO booking_containers VALUES('${id(1)}','${id(2)}','${id(3)}');
      INSERT INTO container_visits VALUES('${id(3)}','${id(2)}','active',now()-interval '2 days','port_vessel',NULL,NULL,'BL-A');
      INSERT INTO yard_slots VALUES('${id(4)}');
      INSERT INTO container_positions VALUES('${id(2)}','${id(4)}',true,NULL,now()-interval '1 day');`);
  });
  afterEach(async()=>{await db.query('ROLLBACK');});
  const reason = async()=> (await db.query('SELECT pg_temp.pickup_yard_block_reason($1) AS reason',[id(1)])).rows[0].reason;
  const source = async (n,bl='BL-A',discharged=true,arrived=true) => {
    await db.query('INSERT INTO shipping_manifests VALUES($1,$2)',[id(n),payload('SHIP-'+n,bl,discharged)]);
    if(arrived) await db.query("INSERT INTO terminal_vessel_calls VALUES($1,now()-interval '3 days')",['manifest:'+id(n)]);
  };
  test('a copied booking on an unarrived voyage cannot block the actual discharged stay',async()=>{
    await source(5);
    await db.query('INSERT INTO shipping_manifests VALUES($1,$2)',[id(6),payload('NEW-SHIP','BL-B',false,[{id:'BK-PICKUP'}])]);
    expect(await reason()).toBeNull();
  });
  test('only the exact source can prove arrival, another vessel arrival is insufficient',async()=>{
    await source(5,'BL-A',true,false); await source(6,'BL-B');
    expect(await reason()).toContain('Chưa xác nhận tàu cập cảng');
  });
  test('a planned/reserved container is still blocked despite an arrived vessel',async()=>{
    await source(5); await db.query("UPDATE container_visits SET visit_status='planned',started_at=NULL");
    expect(await reason()).toContain('chưa có trong bãi');
  });
  test('the exact visit still requires a current placement after its actual start',async()=>{
    await source(5); await db.query("UPDATE container_positions SET placed_at=now()-interval '4 days'");
    expect(await reason()).toContain('Chưa có vị trí thực tế');
  });
  test('ambiguous bill evidence is rejected rather than selecting the newest manifest',async()=>{
    await source(5);await source(6);
    expect(await reason()).toContain('Có nhiều hồ sơ nhập');
  });
  test('an explicit source reference resolves duplicate bill records',async()=>{
    await source(5);await source(6,'BL-A',false,false);
    await db.query('UPDATE container_visits SET source_reference=$1',[id(5)]);
    expect(await reason()).toBeNull();
  });
});
