'use strict';
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn()}}));
jest.mock('../src/models/User',()=>({User:{findByPk:jest.fn()}}));
jest.mock('../src/modules/booking-dispatch/dispatch.realtime',()=>({pumpDispatchEvents:jest.fn()}));
const {sequelize}=require('../src/config/database');
const {syncManifestGateBookings}=require('../src/modules/booking-dispatch/dispatch.service');
test('a quarantined manifest appointment is not retried through direct ePort fallback',async()=>{
 const original=process.env.NODE_ENV;process.env.NODE_ENV='development';
 const trip={sourceContainerId:'line1',containerNumber:'HLXU8300789',vehicle:{plateNumber:'TEST-001'},driver:{fullName:'Test driver'},appointmentStart:'2026-12-12T08:00:00Z'};
 sequelize.query.mockImplementation(async sql=>{
   if(sql.includes("payload->'generatedBookings'"))return [{bookings:[{id:'BK-OLD',containerId:'HLXU8300789',direction:'EXPORT',syncDisabled:true}]}];
   if(sql.includes('eport_service_registrations'))return [{id:'order1',draftId:'draft1',orderStatus:'APPROVED',paymentStatus:'PAID',snapshot:{content:{flow:'EXPORT',delivery:{trips:[trip]},lines:[{sourceContainerId:'line1',containerNumber:'HLXU8300789'}]},containers:[{sourceContainerId:'line1',containerNumber:'HLXU8300789'}]}}];
   return [];
 });
 try{await syncManifestGateBookings();expect(sequelize.transaction).not.toHaveBeenCalled();expect(sequelize.query.mock.calls.every(([sql])=>!/^\s*(INSERT|UPDATE|DELETE)/i.test(sql))).toBe(true)}
 finally{process.env.NODE_ENV=original}
});

test('completed voyages never recreate gate bookings or retry the exact ePort trip',async()=>{
 const original=process.env.NODE_ENV;process.env.NODE_ENV='development';
 sequelize.query.mockClear();sequelize.transaction.mockClear();
 sequelize.query.mockImplementation(async sql=>{
  if(sql.includes("payload->'generatedBookings'"))return [{voyageCompleted:true,bookings:[{id:'BK-HISTORICAL',containerId:'EGHU5202028',direction:'IMPORT',cargoDeclarationId:'BL-HIST'}]}];
  if(sql.includes('eport_service_registrations'))return [{id:'history-order',draftId:'history-draft',orderStatus:'APPROVED',snapshot:{content:{flow:'IMPORT',delivery:{trips:[{containerNumber:'EGHU5202028',driverName:'Driver',truckPlate:'TEST-002'}]}},containers:[{containerNumber:'EGHU5202028',blNumber:'BL-HIST'}]}}];
  return [];
 });
 try{await syncManifestGateBookings();expect(sequelize.transaction).not.toHaveBeenCalled();expect(sequelize.query.mock.calls.every(([sql])=>!/^\s*(INSERT|UPDATE|DELETE)/i.test(sql))).toBe(true);}
 finally{process.env.NODE_ENV=original;}
});

test('departed import voyage still schedules pickup when the container has an open stay from that manifest',async()=>{
 const original=process.env.NODE_ENV;process.env.NODE_ENV='development';
 sequelize.query.mockClear();sequelize.transaction.mockClear();
 sequelize.transaction.mockImplementation(async()=>undefined);
 sequelize.query.mockImplementation(async sql=>{
  if(sql.includes("payload->'generatedBookings'"))return [{id:'m-hek',manifestNumber:'MNF-HEK',direction:'IMPORT',voyageCompleted:true,bookings:[{id:'BK-IMP-HEK-1010',containerId:'EGHU7701010',direction:'IMPORT',operation:'Pickup',status:'Ready',driverName:'Driver',licensePlate:'43C-920.10',transportSubmitted:true}]}];
  if(sql.includes("v.visit_status='active' AND v.source_reference IN"))return [{'?column?':1}];
  return [];
 });
 try{await syncManifestGateBookings();expect(sequelize.transaction).toHaveBeenCalled();}
 finally{process.env.NODE_ENV=original;sequelize.transaction.mockReset();}
});
