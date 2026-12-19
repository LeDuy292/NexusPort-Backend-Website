'use strict';
const { decorate, checkCall } = require('../src/modules/booking-dispatch/dispatch.policy');
const { matchRegistration } = require('../src/modules/booking-dispatch/manifest-booking-source');
const now = new Date('2026-12-19T15:00:00Z');
const ready = { status: 'ready', appointmentStart: '2026-12-20T01:00:00Z', dispatch: {status:'ready'} };
test('driver and dispatcher receive cargo, fleet, capacity and paused automatic reasons together', () => {
  const result = decorate({...ready,pickupBlockReason:'CMAU4012030: Chưa xác nhận hạ bãi.',fleetBusy:true}, now,
    {available:0,automatic:false}).coordination;
  expect(result.canCall).toBe(false);
  expect(result.blockReasons).toHaveLength(3);
  expect(result.automaticBlockReasons[0]).toMatch(/tạm dừng/);
});
test('a pause stops automatic calls but preserves manual call eligibility', () => {
  expect(decorate(ready,now,{available:2,automatic:false}).coordination).toMatchObject({canCall:true,blockReasons:[]});
});
test('an old route diagnostic does not prevent re-evaluating a repaired call', () => {
  expect(()=>checkCall({...ready,admissionBlockReason:'Chưa có điểm giao nhận'},now)).not.toThrow();
});
test('resolved diagnostics do not appear as blockers for an issued or finished entry', () => {
  for (const status of ['called','acknowledged']) {
    expect(decorate({...ready,pickupBlockReason:'old',dispatch:{status}},now,{automatic:false,available:0}).coordination.blockReasons).toEqual([]);
  }
});
test('same container on a newer unrelated ePort order cannot replace an explicit registration', () => {
  const booking={containerId:'CMAU4012030',direction:'IMPORT',eportOrderId:'old'};
  const old={containerNo:'CMAU4012030',direction:'IMPORT',eportOrderId:'old'};
  const other={...old,eportOrderId:'new'};
  expect(matchRegistration(booking,[other,old])).toBe(old);
  expect(matchRegistration(booking,[other])).toBeNull();
});
test('without an explicit registration, require the exact bill and direction, reject ambiguous trips', () => {
  const booking={containerId:'CMAU4012030',direction:'IMPORT',blNumber:'BL-A'};
  const trip={containerNo:'CMAU4012030',direction:'IMPORT',blNumber:'BL-A'};
  expect(matchRegistration(booking,[trip])).toBe(trip);
  expect(matchRegistration({...booking,blNumber:'BL-B'},[trip])).toBeNull();
  expect(matchRegistration(booking,[trip,{...trip}])).toBeNull();
  expect(matchRegistration(booking,[{...trip,direction:'EXPORT'}])).toBeNull();
});
