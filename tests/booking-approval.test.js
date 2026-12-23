'use strict';
const { synchronizedBookingStatus } = require('../src/modules/booking-dispatch/booking-approval');
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn()}}));
const {extractEportRegistrationTrips}=require('../src/modules/booking-dispatch/dispatch.service');
test.each([['PENDING','RECEIVED','Pending'],['PENDING','PENDING_APPROVAL','Pending'],['APPROVED','APPROVED','Ready']])(
  'registration approval %s / %s controls synchronized readiness even when paid', (approvalStatus,orderStatus,expected)=>{
    const result=extractEportRegistrationTrips([{id:'registration',approvalStatus,orderStatus,paymentStatus:'PAID',snapshot:{content:{
      delivery:{trips:[{containerNumber:'CMAU7701100',driverName:'Driver',truckPlate:'43C-11000'}]},
    }}}]);
    expect(result.allActiveTrips[0].status).toBe(expected);
  });
test.each(['pending','under review','WaitingTransport'])('payment and fleet assignment never approve %s source bookings', status => {
  expect(synchronizedBookingStatus({ status, portBillPaid: true, transportSubmitted: true })).toBe('pending');
});
test('a dispatcher-approved service order approves its pending appointment', () => {
  expect(synchronizedBookingStatus({ status:'Ready', approvalStatus:'APPROVED', portBillPaid:true }, {status:'pending'})).toBe('ready');
  expect(synchronizedBookingStatus({ status:'Approved', approvalStatus:'APPROVED' }, {status:'pending'})).toBe('approved');
});
test('a pending appointment stays pending until the dispatcher approves the order, even when paid', () => {
  expect(synchronizedBookingStatus({ status:'Ready', approvalStatus:'PENDING', portBillPaid:true }, {status:'pending'})).toBe('pending');
  expect(synchronizedBookingStatus({ status:'Ready', approvalStatus:'NOT_REQUIRED', portBillPaid:true }, {status:'pending'})).toBe('pending');
  expect(synchronizedBookingStatus({ status:'Ready', portBillPaid:true, transportSubmitted:true }, {status:'pending'})).toBe('pending');
});
test('pending service approval cannot grant readiness', () => {
  expect(synchronizedBookingStatus({status:'Ready',approvalStatus:'PENDING',portBillPaid:true})).toBe('pending');
});
test('approved appointments remain usable and may become paid-ready', () => {
  expect(synchronizedBookingStatus({status:'Approved',approvalStatus:'APPROVED'}, {status:'approved'})).toBe('approved');
  expect(synchronizedBookingStatus({status:'Ready',approvalStatus:'APPROVED'}, {status:'approved'})).toBe('ready');
});
