'use strict';
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn((options,fn)=>fn({id:'sync'}))}}));
const {sequelize}=require('../src/config/database');
const {syncManifestGateBookings}=require('../src/modules/booking-dispatch/dispatch.service');
const manifest={id:'manifest-a',bookings:[{id:'BK-IMPORT',direction:'IMPORT',status:'Ready',containerNumber:'CMAU4012030',containerId:'CMAU4012030',blNumber:'BL-A',driverName:'Driver',licensePlate:'43C-12345'}]};
let originalEnv, warning;
beforeEach(()=>{
 originalEnv=process.env.NODE_ENV;process.env.NODE_ENV='development';
 warning=jest.spyOn(console,'warn').mockImplementation(()=>{});
 sequelize.query.mockReset();
});
afterEach(()=>{process.env.NODE_ENV=originalEnv;warning.mockRestore();});
function fixtures(visits){
 sequelize.query.mockImplementation(async sql=>{
   if(sql.includes('FROM shipping_manifests'))return [manifest];
   if(sql.includes('FROM drivers ORDER'))return [{id:'driver',full_name:'Driver',carrier_id:'carrier'}];
   if(sql==='SELECT id, carrier_id, plate_number FROM trucks')return [{id:'truck',plate_number:'43C-12345',carrier_id:'carrier'}];
   if(sql.includes('FROM bookings WHERE booking_code'))return [{id:'booking',driver_id:'driver',truck_id:'truck',status:'ready',booking_type:'pickup',description:null}];
   if(sql.includes('FROM containers WHERE'))return [{id:'container'}];
   if(sql.includes('FROM container_visits v'))return visits;
   if(sql.includes('SELECT 1 FROM booking_containers'))return [{one:1}];
   return [];
 });
}
test('missing exact source rolls back synchronization without creating an in-yard master or fictional stay',async()=>{
 fixtures([]);await syncManifestGateBookings();
 expect(warning).toHaveBeenCalledWith(expect.any(String),'BK-IMPORT',expect.stringContaining('đúng B/L'));
 const writes=sequelize.query.mock.calls.map(([sql])=>sql).filter(sql=>/\b(INSERT|UPDATE|DELETE)\b/.test(sql.replace('FOR UPDATE','')));
 expect(writes).toEqual([]);
});
test('multiple matching stays are rejected rather than choosing the newest',async()=>{
 fixtures([{id:'old'},{id:'new'}]);await syncManifestGateBookings();
 expect(warning).toHaveBeenCalledWith(expect.any(String),'BK-IMPORT',expect.stringContaining('nhiều lượt tiếp nhận'));
});
test('replaying a planned stay preserves its physical state and original appointment',async()=>{
 fixtures([{id:'planned',visit_status:'planned',started_at:null}]);await syncManifestGateBookings();
 expect(warning).not.toHaveBeenCalled();
 const statements=sequelize.query.mock.calls.map(([sql])=>sql);
 expect(statements.some(sql=>/UPDATE container_visits|INSERT INTO container_visits|UPDATE containers|INSERT INTO container_positions/.test(sql))).toBe(false);
 expect(statements.at(-1)).toBe('SET CONSTRAINTS ALL IMMEDIATE');
});
