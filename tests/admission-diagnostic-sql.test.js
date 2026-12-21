'use strict';
process.env.DB_POOL_MAX='1';
jest.mock('../src/config/socket',()=>({emitToDriver:jest.fn(),emitToDispatchers:jest.fn()}));
const {sequelize}=require('../src/config/database');
const admission=require('../src/modules/booking-dispatch/yard-admission');
const {emitToDriver,emitToDispatchers}=require('../src/config/socket');
const sqlSuite=process.env.RUN_ADMISSION_DB_TESTS==='1'?describe:describe.skip;
sqlSuite('shared admission diagnostic against connection-local SQL fixtures',()=>{
  const booking='00000000-0000-4000-8000-000000000001';
  beforeAll(async()=>{
    const url=new URL(process.env.DATABASE_URL);
    if(url.hostname!=='127.0.0.1'||!url.pathname.startsWith('/nexusport_fix_check_'))throw Error('Dedicated local database required');
    await sequelize.query(`CREATE TEMP TABLE booking_admission_blocks(booking_id uuid PRIMARY KEY,dispatch_version integer,reason text,checked_at timestamptz);
      CREATE TEMP TABLE booking_dispatch_state(booking_id uuid,version integer,status text);
      CREATE TEMP TABLE bookings(id uuid,driver_id uuid);
      CREATE TEMP TABLE drivers(id uuid,user_id uuid);
      INSERT INTO booking_dispatch_state VALUES('${booking}',4,'ready');
      INSERT INTO bookings VALUES('${booking}','00000000-0000-4000-8000-000000000002');
      INSERT INTO drivers VALUES('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003');`);
  });
  afterAll(async()=>{await sequelize.close();});
  test('a changed business failure notifies both roles once, retries do not spam or change readiness',async()=>{
    await admission.recordBlock(booking,4,'Chưa có điểm giao nhận');
    await admission.recordBlock(booking,4,'Chưa có điểm giao nhận');
    expect(emitToDriver).toHaveBeenCalledTimes(1);
    expect(emitToDriver.mock.calls[0][0]).toBe('00000000-0000-4000-8000-000000000003');
    expect(emitToDispatchers).toHaveBeenCalledTimes(1);
    const [states]=await sequelize.query('SELECT version,status FROM booking_dispatch_state');
    expect(states).toEqual([{version:4,status:'ready'}]);
    await admission.recordBlock(booking,3,'Stale command must not overwrite');
    const [blocks]=await sequelize.query('SELECT reason,dispatch_version FROM booking_admission_blocks');
    expect(blocks).toEqual([{reason:'Chưa có điểm giao nhận',dispatch_version:4}]);
  });
});
