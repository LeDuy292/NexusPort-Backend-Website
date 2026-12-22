jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),QueryTypes:{SELECT:'SELECT'}}}));
jest.mock('../src/modules/trips/trips.service',()=>({getTripById:jest.fn()}));
jest.mock('../src/modules/yard/yard-incidents',()=>({createReport:jest.fn()}));
const {sequelize}=require('../src/config/database');const insights=require('../src/modules/trips/trip-insights');
const trips=require('../src/modules/trips/trips.service');const incidents=require('../src/modules/yard/yard-incidents');
beforeEach(()=>{jest.clearAllMocks();});
test('summary is scoped to the authenticated driver independently of page filters',async()=>{
 const summary={total:130,assigned:20,inProgress:50,unfinished:70,completed:50,cancelled:10};sequelize.query.mockResolvedValue([summary]);
 expect(await insights.getDriverTripSummary('account-driver')).toEqual(summary);
 expect(sequelize.query.mock.calls[0][0]).toContain('WHERE driver_id=:driverId');expect(sequelize.query.mock.calls[0][1].replacements).toEqual({driverId:'account-driver'});
});
test('cargo comes from the exact booking declaration and current active stay',async()=>{
 sequelize.query.mockResolvedValue([{grossWeightKg:'31250.000',sealNumber:'SEAL'}]);const result=await insights.getTripCargo('booking-02');
 expect(result[0].grossWeightKg).toBe(31250);const [sql,options]=sequelize.query.mock.calls[0];
 expect(options.replacements.bookingId).toBe('booking-02');expect(sql).toContain('d.id=bc.declaration_id');expect(sql).toContain("v.visit_status='active'");expect(sql).not.toContain('c.seal_no');
});
test('a driver cannot report an incident for another driver trip',async()=>{
 trips.getTripById.mockRejectedValue(Object.assign(Error('Forbidden'),{statusCode:404}));
 await expect(insights.reportDriverTripIncident({id:'driver-01'},'trip-02',{category:'YARD',urgency:'NORMAL',description:'Lỗi thiết bị tại bãi.'})).rejects.toThrow('Forbidden');
 expect(trips.getTripById).toHaveBeenCalledWith('trip-02','driver-01');expect(incidents.createReport).not.toHaveBeenCalled();
});
test('incident metadata is resolved on server and a driver report cannot trigger a damage invoice',async()=>{
 trips.getTripById.mockResolvedValue({id:'trip-01',tripCode:'TRIP-01',bookingId:'booking-01',containerNo:'CONT-01',truckPlate:'43C-001',containers:[{currentYardLocation:'A01.02.02.2'}]});incidents.createReport.mockResolvedValue({id:'incident',code:'SC-01'});
 await insights.reportDriverTripIncident({id:'driver-01',role:'Driver'},'trip-01',{category:'CONTAINER',urgency:'HIGH',description:'Phát hiện hư hỏng vỏ.',containerNo:'WRONG'});
 expect(incidents.createReport.mock.calls[0][1]).toMatchObject({containerNo:'CONT-01',location:'A01.02.02.2',severity:'HIGH'});expect(incidents.createReport.mock.calls[0][2]).toEqual({assessDamage:false});
});

const sqlTest=process.env.RUN_DRIVER_INSIGHTS_DB_TESTS==='1'?test:test.skip;
sqlTest('real SQL summary counts completed, unfinished and cancelled across all pages without another driver',async()=>{
 const path=require('path');require('dotenv').config({path:path.resolve(__dirname,'../node-core/.env'),quiet:true});
 const raw=process.env.DATABASE_URL;const client=new(require('pg').Client)({connectionString:raw.replace(/\?.*/,''),ssl:/sslmode=(?!disable)/.test(raw)||process.env.DB_SSL==='true'||process.env.DB_SSL_MODE==='require'?{rejectUnauthorized:false}:false});
 await client.connect();try{
  await client.query('CREATE TEMP TABLE transport_trips(driver_id uuid,status text)');
  const mine='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
  for(const status of ['Assigned','Gate In','Container Delivered','Completed','Gate Out Completed','Vehicle Returned','Cancelled'])await client.query('INSERT INTO transport_trips VALUES($1,$2)',[mine,status]);
  await client.query("INSERT INTO transport_trips SELECT $1,'Completed' FROM generate_series(1,60)",[other]);
  const result=(await client.query(insights.summarySql.replace(':driverId','$1'),[mine])).rows[0];
  expect(result).toEqual({total:7,assigned:1,inProgress:2,unfinished:3,completed:3,cancelled:1});
 }finally{await client.end();}
},30000);