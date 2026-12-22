'use strict';
const { synchronizedBookingStatus } = require('../src/modules/booking-dispatch/booking-approval');
test.each(['pending','under review','WaitingTransport'])('payment and fleet assignment never approve %s source bookings', status => {
  expect(synchronizedBookingStatus({ status, portBillPaid: true, transportSubmitted: true })).toBe('pending');
});
test('synchronization preserves pending appointment approval even if the service order is paid and approved', () => {
  expect(synchronizedBookingStatus({ status:'Ready', approvalStatus:'APPROVED', portBillPaid:true }, {status:'pending'})).toBe('pending');
});
test('pending service approval cannot grant readiness', () => {
  expect(synchronizedBookingStatus({status:'Ready',approvalStatus:'PENDING',portBillPaid:true})).toBe('pending');
});
test('approved appointments remain usable and may become paid-ready', () => {
  expect(synchronizedBookingStatus({status:'Approved',approvalStatus:'APPROVED'}, {status:'approved'})).toBe('approved');
  expect(synchronizedBookingStatus({status:'Ready',approvalStatus:'APPROVED'}, {status:'approved'})).toBe('ready');
});
