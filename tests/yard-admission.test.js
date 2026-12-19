'use strict';
jest.mock('../src/config/database', () => ({ sequelize: { query: jest.fn(), transaction: jest.fn() } }));
jest.mock('../src/modules/booking-dispatch/dispatch.service', () => ({ act: jest.fn() }));
jest.mock('../src/config/socket', () => ({emitToDriver:jest.fn(),emitToDispatchers:jest.fn()}));
const { sequelize } = require('../src/config/database');
const { act } = require('../src/modules/booking-dispatch/dispatch.service');
const admission = require('../src/modules/booking-dispatch/yard-admission');
beforeEach(() => {
  jest.clearAllMocks(); sequelize.query.mockReset();
  delete process.env.YARD_VEHICLE_CAPACITY; delete process.env.YARD_AUTO_ADMISSION;
});
afterEach(() => { delete process.env.YARD_VEHICLE_CAPACITY; delete process.env.YARD_AUTO_ADMISSION; });
test('capacity counts vehicles plus outstanding invitations, with no double-count at Gate In', async () => {
  sequelize.query.mockResolvedValueOnce([{ inside: 28, occupied: 30 }]).mockResolvedValueOnce([{ inside: 29, occupied: 30 }]);
  expect(await admission.snapshot()).toMatchObject({ capacity: 30, inside: 28, reserved: 2, available: 0 });
  expect(await admission.snapshot()).toMatchObject({ inside: 29, reserved: 1, available: 0 });
  expect(sequelize.query.mock.calls[0][0]).toContain('SELECT booking_id FROM inside UNION SELECT booking_id FROM reserved');
  expect(sequelize.query.mock.calls[0][0]).toContain("e.valid_until>now()");
});
test('full yard rejects admission even if a caller bypasses the disabled button', async () => {
  sequelize.query.mockResolvedValue([{ inside: 30, occupied: 30 }]);
  await expect(admission.requireSpace({})).rejects.toMatchObject({ statusCode: 409 });
  expect(act).not.toHaveBeenCalled();
});
test('invalid capacity defaults to thirty and over-capacity never advertises negative places', async () => {
  process.env.YARD_VEHICLE_CAPACITY = '-1';
  sequelize.query.mockResolvedValue([{ inside: 31, occupied: 32 }]);
  expect(await admission.snapshot()).toMatchObject({ capacity: 30, available: 0 });
});
test('automatic calls stop after the last available place and use current dispatch version', async () => {
  sequelize.query.mockResolvedValueOnce([{ automatic: true }])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([{ inside: 29, occupied: 29 }])
    .mockResolvedValueOnce([{ id: 'next', version: 4 }, { id: 'later', version: 7 }])
    .mockResolvedValueOnce([{ inside: 29, occupied: 30 }]);
  act.mockResolvedValue({});
  await admission.runAutoAdmission();
  expect(act).toHaveBeenCalledTimes(1);
  expect(act).toHaveBeenCalledWith(null, 'Dispatcher', 'next', 'call', expect.objectContaining({ expectedVersion: 4 }));
  expect(sequelize.query.mock.calls[3][0]).toContain("'call_expired','entry_expired','released'");
  expect(sequelize.query.mock.calls[3][1].replacements.early).toBe(4320);
});
test('the persisted pause prevents the worker from selecting or calling vehicles', async () => {
  sequelize.query.mockResolvedValueOnce([{ automatic: false }]);
  await admission.runAutoAdmission();
  expect(sequelize.query).toHaveBeenCalledTimes(1);
  expect(act).not.toHaveBeenCalled();
});
test('a rejected automatic call retains its reason without modifying readiness or physical events', async () => {
  sequelize.query.mockResolvedValueOnce([{automatic:true}]).mockResolvedValueOnce([])
    .mockResolvedValueOnce([{inside:0,occupied:0}]).mockResolvedValueOnce([{id:'blocked',version:4}])
    .mockResolvedValueOnce([]).mockResolvedValueOnce([{inside:0,occupied:0}]);
  act.mockRejectedValueOnce(Object.assign(new Error('Chưa có vị trí thực tế trong bãi.'),{statusCode:409}));
  await admission.runAutoAdmission();
  const diagnostic = sequelize.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO booking_admission_blocks'));
  expect(diagnostic[1].replacements).toMatchObject({bookingId:'blocked',version:4,reason:'Chưa có vị trí thực tế trong bãi.'});
  expect(diagnostic[0]).not.toMatch(/UPDATE bookings|UPDATE containers|UPDATE booking_dispatch_state/);
});
test('a new blocking reason refreshes the dispatcher and the assigned driver login', async () => {
  const {emitToDriver,emitToDispatchers}=require('../src/config/socket');
  sequelize.query.mockResolvedValueOnce([{automatic:true}]).mockResolvedValueOnce([])
    .mockResolvedValueOnce([{inside:0,occupied:0}]).mockResolvedValueOnce([{id:'blocked',version:4}])
    .mockResolvedValueOnce([{user_id:'driver-login'}]).mockResolvedValueOnce([{inside:0,occupied:0}]);
  act.mockRejectedValueOnce(Object.assign(new Error('Chưa có điểm giao nhận'),{statusCode:409}));
  await admission.runAutoAdmission();
  expect(emitToDriver).toHaveBeenCalledWith('driver-login','booking:dispatch_updated',{bookingId:'blocked',kind:'admission_blocked'});
  expect(emitToDispatchers).toHaveBeenCalledWith('booking:dispatch_updated',{bookingId:'blocked',kind:'admission_blocked'});
});
test('assignment requires an approved reception point and cannot move physical cargo', async () => {
  sequelize.query.mockResolvedValueOnce([]);
  expect(await admission.assignDestination('booking', {})).toBe(false);
  expect(sequelize.query).toHaveBeenCalledTimes(1);
  sequelize.query.mockReset().mockResolvedValueOnce([{ location: 'A-S1' }]).mockResolvedValueOnce([]);
  expect(await admission.assignDestination('booking', {})).toBe(true);
  expect(sequelize.query.mock.calls[0][0]).toContain('JOIN from_gate USING(id) JOIN to_exit USING(id)');
  const sql = sequelize.query.mock.calls[1][0];
  expect(sql).toContain('INSERT INTO driver_route_instructions');
  expect(sql).toContain('NOT EXISTS');
  expect(sql).not.toMatch(/UPDATE containers|INSERT INTO yard_tasks|UPDATE bookings|INSERT INTO container_positions/);
});
