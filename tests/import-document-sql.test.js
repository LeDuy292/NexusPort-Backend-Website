'use strict';
const { randomUUID } = require('crypto');
process.env.DB_POOL_MAX = '1';
jest.mock('../src/modules/document-workflow/companyNotify', () => ({ notifyDoIssued: jest.fn() }));
const { sequelize } = require('../src/config/database');
const repo = require('../src/modules/shipping-line/shippingLine.repository');
const service = require('../src/modules/import-documents/importDocuments.service');
const sqlTests = process.env.RUN_DOCUMENT_DB_TESTS === '1' ? describe : describe.skip;

sqlTests('D/O atomic publication against PostgreSQL temporary fixtures', () => {
  const actor = { id: randomUUID(), role: 'Shipping Line', username: 'sql-test' };
  const shipment = randomUUID(), company = randomUUID(), container = randomUUID();
  const number = 'CSQU3054383', bl = 'BL-ATOMIC-' + randomUUID().slice(0, 8);
  const select = async sql => (await sequelize.query(sql))[0];
  beforeAll(async () => {
    if (process.env.TRACE_DOCUMENT_SQL === '1') sequelize.options.logging = sql => console.log(sql);
    const url = new URL(process.env.DATABASE_URL);
    if (url.hostname !== '127.0.0.1' || !url.pathname.startsWith('/nexusport_fix_check_')) throw Error('Dedicated local test database required');
    for (const table of ['carriers','import_shipments','bills_of_lading','delivery_orders','container_visits','container_visit_access','shipment_document_events']) {
      await sequelize.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
    }
    await sequelize.query(`CREATE TEMP TABLE containers(id uuid,container_no text);
      CREATE TEMP SEQUENCE delivery_order_number_seq;
      CREATE TEMP SEQUENCE doc_test_event_seq;
      ALTER TABLE shipment_document_events ALTER COLUMN id SET DEFAULT nextval('doc_test_event_seq');`);
    await sequelize.query('INSERT INTO carriers(id,company_name) VALUES(:company,\'Atomic Importer\')', {replacements:{company}});
    await repo.insertBl({id:randomUUID(),blNumber:bl,direction:'IMPORT',blType:'SEAWAY_BILL',status:'ISSUED',
      consignee:'Atomic Importer',shipper:'Shipper',freightStatus:'PREPAID',localChargesStatus:'PAID',inManifest:true,
      containers:[{containerNumber:number,isoType:'20GP',sealNumber:'REAL-SEAL'}]});
    await sequelize.query(`INSERT INTO import_shipments(id,bl_number,line_user_id,consignee_company_id,status,bl_type,containers,notice)
      VALUES(:shipment,:bl,:actor,:company,'RELEASE_VERIFIED','SeawayBill',CAST(:containers AS jsonb),'{"cargo":{"containerCount":1}}')`,
      {replacements:{shipment,bl,actor:actor.id,company,containers:JSON.stringify([{containerNumber:number}])}});
    await sequelize.query('INSERT INTO containers VALUES(:container,:number)',{replacements:{container,number}});
    await sequelize.query("INSERT INTO container_visits(visit_reference,container_id,visit_status,started_at) VALUES('ATOMIC-TEST',:container,'active',now())",{replacements:{container}});
  }, 30000);
  afterAll(async () => { await sequelize.close(); });

  test('a link error rolls back D/O, audit and permissions; retry commits once, including concurrent retries', async () => {
    await sequelize.query(`CREATE FUNCTION pg_temp.reject_doc_link() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Injected ePort failure'; END $$;
      CREATE TRIGGER reject_doc_link BEFORE UPDATE ON container_visits FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_doc_link();`);
    await expect(service.issueDo(shipment,{},actor)).rejects.toThrow('Injected ePort failure');
    expect(await select('SELECT status,do_number FROM import_shipments')).toEqual([{status:'RELEASE_VERIFIED',do_number:null}]);
    expect(await select('SELECT count(*)::int AS n FROM delivery_orders')).toEqual([{n:0}]);
    expect(await select('SELECT count(*)::int AS n FROM shipment_document_events')).toEqual([{n:0}]);
    expect(await select('SELECT count(*)::int AS n FROM container_visit_access')).toEqual([{n:0}]);
    await sequelize.query('DROP TRIGGER reject_doc_link ON container_visits');
    const issued = await service.issueDo(shipment,{},actor);
    expect(issued.status).toBe('DO_ISSUED');
    expect(await select('SELECT count(*)::int AS n FROM delivery_orders')).toEqual([{n:1}]);
    expect(await select('SELECT count(*)::int AS n FROM container_visit_access')).toEqual([{n:1}]);
    expect((await select('SELECT bl_booking_no,valid_to IS NOT NULL AS valid FROM container_visits'))[0]).toEqual({bl_booking_no:bl,valid:true});
    const retries = await Promise.all([service.issueDo(shipment,{},actor),service.issueDo(shipment,{},actor)]);
    expect(retries.map(r=>r.doNumber)).toEqual([issued.doNumber,issued.doNumber]);
    expect(await select('SELECT count(*)::int AS n FROM delivery_orders')).toEqual([{n:1}]);
  }, 30000);
});
