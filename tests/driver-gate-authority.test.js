 'use strict';
jest.mock('../src/middlewares/authenticate', () => ({ authenticate: (req, res, next) => {
 if (!req.headers['x-test-role']) return res.sendStatus(401);
 req.user = { id: 'driver', role: req.headers['x-test-role'] }; next();
} }));
jest.mock('../src/modules/driver-bookings/driver-bookings.service', () => ({}));
jest.mock('../src/modules/users/driver-assignment.service', () => ({}));
jest.mock('../src/config/database', () => ({ sequelize: { transaction: jest.fn(), query: jest.fn() } }));
jest.mock('../src/modules/booking-dispatch/yard-admission', () => ({}));
jest.mock('../src/modules/booking-dispatch/pickup-readiness', () => ({}));
const express = require('express'); const request = require('supertest');
const { sequelize } = require('../src/config/database');
const { recordEntryPassage } = require('../src/modules/gate-iot/gate-entry-admission');
const app = express(); app.use(express.json()); app.use('/api/driver-bookings', require('../src/modules/driver-bookings/driver-bookings.routes'));
beforeEach(() => jest.clearAllMocks());
test('old APK passage endpoint rejects drivers without any database mutation', async () => {
 const path = '/api/driver-bookings/33333333-3333-4333-8333-333333333333/passed-gate';
 expect((await request(app).post(path)).status).toBe(401);
 const response = await request(app).post(path).set('x-test-role', 'Driver').send({});
 expect(response.status).toBe(403); expect(response.body.success).toBe(false);
 expect(sequelize.transaction).not.toHaveBeenCalled(); expect(sequelize.query).not.toHaveBeenCalled();
});
test.each([{ source: 'driver' }, { driverUserId: 'driver', source: 'auto' }])('passage service rejects driver-originated input: %j', async input => {
 await expect(recordEntryPassage(input)).rejects.toMatchObject({ statusCode: 403 });
 expect(sequelize.transaction).not.toHaveBeenCalled(); expect(sequelize.query).not.toHaveBeenCalled();
});
