import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { createDepartureOutcomesRouter } from './departure-outcomes.controller';
import { errorHandler } from '../../api/middleware/error.middleware';
jest.mock('../../infrastructure/database/db', () => ({ query: jest.fn() }));
jest.mock('../../shared/utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() } }));

describe('departure list filters and historical detail boundary', () => {
  const actorId = randomUUID(), outcomeId = randomUUID(), secret = 'departure-details-unit-test';
  const execute = jest.fn();
  const app = express();
  app.use('/outcomes', createDepartureOutcomesRouter(execute));
  app.use(errorHandler);
  const token = () => jwt.sign({ sub: actorId }, secret);
  let originalSecret: string | undefined;
  beforeAll(() => { originalSecret = process.env.JWT_SECRET; process.env.JWT_SECRET = secret; });
  afterAll(() => { if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret; });
  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => sql.startsWith('SELECT id,role')
      ? { rows: [{ id: actorId, role: 'Dispatcher' }] } : { rows: [] });
  });
  it.each(['arrived', 'not-arrived', 'all'])('filters %s at the database before limiting the list', async arrival => {
    const response = await request(app).get(`/outcomes?arrival=${arrival}`).auth(token(), { type: 'bearer' });
    expect(response.status).toBe(200);
    const [sql, params] = execute.mock.calls[1];
    expect(params[6]).toBe(arrival);
    expect(sql.indexOf("AND ($7::text='all'")).toBeLessThan(sql.indexOf('LIMIT 50'));
    expect(sql).toContain('ORDER BY o.recorded_at DESC,o.id LIMIT 50');
  });
  it('rejects unknown arrival filters before reading outcomes', async () => {
    expect((await request(app).get('/outcomes?arrival=wrong').auth(token(), { type: 'bearer' })).status).toBe(422);
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it('does not load historical cargo or trips when the outcome is outside the authorized scope', async () => {
    expect((await request(app).get(`/outcomes/${outcomeId}`).auth(token(), { type: 'bearer' })).status).toBe(404);
    expect(execute).toHaveBeenCalledTimes(2);
  });
  it('loads only the authorized historical booking and its captured gate booking IDs', async () => {
    execute.mockResolvedValueOnce({ rows: [{ id: actorId, role: 'Dispatcher' }] })
      .mockResolvedValueOnce({ rows: [{ id: outcomeId, bookingNumber: 'HISTORICAL' }] })
      .mockResolvedValueOnce({ rows: [{ cargo: { seal: 'OLD-SEAL' }, trips: [] }] });
    const response = await request(app).get(`/outcomes/${outcomeId}`).auth(token(), { type: 'bearer' });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ bookingNumber: 'HISTORICAL', cargo: { seal: 'OLD-SEAL' } });
    const [sql, params] = execute.mock.calls[2];
    expect(params).toEqual([outcomeId]);
    expect(sql).toContain('e.id=o.export_container_id');
    expect(sql).toContain('t.booking_id=ANY(o.gate_booking_ids)');
    expect(sql).toContain('t.container_no=o.container_no');
    expect(sql).toContain('h.changed_at<=o.recorded_at');
  });
});
