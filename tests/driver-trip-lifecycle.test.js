 'use strict';
// Gate and Yard operations must use canonical staff/device evidence.
jest.mock('../src/config/database', () => ({ sequelize: { transaction: jest.fn(), query: jest.fn() } }));
jest.mock('../src/models/TransportTrip', () => ({ TransportTrip: { findOne: jest.fn() }, TransportTripHistory: { create: jest.fn() }, NEXT_STATUS_MAP: {}, TRIP_STATUS_ORDER: [] }));
jest.mock('../src/config/socket', () => ({ emitTripStatusUpdated: jest.fn(), emitTripAssigned: jest.fn() }));
jest.mock('../src/modules/trips/trip-insights', () => ({}));
jest.mock('../src/middlewares/authenticate', () => ({ authenticate: (req, res, next) => {
 if (!req.headers['x-test-role']) return res.sendStatus(401);
 req.user = { id: 'driver', role: req.headers['x-test-role'] }; next();
} }));
const express = require('express'); const request = require('supertest');
const service = require('../src/modules/trips/trips.service');
const { sequelize } = require('../src/config/database');
const { TransportTrip, TransportTripHistory } = require('../src/models/TransportTrip');
const { emitTripStatusUpdated } = require('../src/config/socket');
const app = express(); app.use(express.json()); app.use('/api', require('../src/modules/trips/trips.routes'));
beforeEach(() => jest.clearAllMocks());
test.each([
 ['gate-in', 'confirmGateIn'], ['gate-out', 'confirmGateOut'],
 ['deliver-container', 'confirmContainerDelivery'], ['arrive-yard', 'confirmArrivedAtYard'],
])('legacy %s cannot bypass canonical gate/yard evidence', async (path, method) => {
 await expect(service[method]('trip', 'driver', {})).rejects.toMatchObject({ statusCode: 403 });
 const response = await request(app).patch('/api/driver/trips/trip/' + path).set('x-test-role', 'Driver').send({});
 expect(response.status).toBe(403); expect(response.body.success).toBe(false);
 expect(sequelize.transaction).not.toHaveBeenCalled(); expect(sequelize.query).not.toHaveBeenCalled();
 expect(TransportTrip.findOne).not.toHaveBeenCalled(); expect(TransportTripHistory.create).not.toHaveBeenCalled();
 expect(emitTripStatusUpdated).not.toHaveBeenCalled();
});
