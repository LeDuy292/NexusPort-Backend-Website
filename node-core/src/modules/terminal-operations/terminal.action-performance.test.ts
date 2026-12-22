import { randomUUID } from 'crypto';
import { TerminalOperationsService, TerminalAction } from './terminal.service';

describe('scoped terminal reads and committed confirmation responses', () => {
  const voyageId = randomUUID(), key = `export:${voyageId}`;
  const empty = { voyages: [], documents: [], manifests: [], states: [], containers: [] };
  it('only requests physical export evidence for the selected voyage, while preserving source identities', async () => {
    const client = { query: jest.fn(async (_sql: string) => [
      { rows: [{ id: voyageId, vessel_name: 'SHIP', voyage_number: 'V1' }] },
      { rows: [] }, { rows: [] }, { rows: [] }, { rows: [] },
    ]), release: jest.fn() };
    const service = new TerminalOperationsService(async () => client as any);
    const result = await (service as any).find(client, key);
    expect(result.key).toBe(key);
    const sql = String(client.query.mock.calls[0][0]);
    expect(sql).toContain(`AND b.voyage_id='${voyageId}'::uuid`);
    expect(sql).toContain('SELECT * FROM export_voyages ORDER BY etd,id');
    expect(sql).toContain('export_departure_at_port(e.id)');
  });
  it('never interpolates malformed call keys into SQL', async () => {
    const client = { query: jest.fn(async (_sql: string) => Array.from({ length: 5 }, () => ({ rows: [] }))), release: jest.fn() };
    const service = new TerminalOperationsService(async () => client as any);
    const malformed = "export:bad'; SELECT secret; --";
    await expect((service as any).find(client, malformed)).rejects.toThrow('Chuyến tàu');
    const sql = String(client.query.mock.calls[0][0]);
    expect(sql).not.toContain(malformed);
    expect(sql).toContain('AND false');
  });
  it('locates locks with a summary, then rechecks physical evidence and returns the audit event after commit', async () => {
    const occurredAt = new Date('2026-12-23T01:00:00Z');
    const client = { query: jest.fn(async (sql: string): Promise<any> => ({ rows:
      sql.startsWith('SELECT * FROM terminal_vessel_calls WHERE') ? [{ version: 0 }]
        : sql.startsWith('INSERT INTO terminal_vessel_events') ? [{ occurredAt, actor: 'dispatcher' }] : [] })), release: jest.fn() };
    const service = new TerminalOperationsService(async () => client as any);
    const before = { key, version: 0, exportVoyageId: voyageId, arrived: false, departed: false, imports: [], exports: [], documentKeys: [], manifestIds: [] };
    const find = jest.spyOn(service as any, 'find').mockResolvedValueOnce(before).mockResolvedValueOnce(before)
      .mockResolvedValueOnce({ ...before, version: 1, arrived: true });
    jest.spyOn(service as any, 'snapshot').mockResolvedValue(empty);
    const input: TerminalAction = { requestId: randomUUID(), callKey: key, expectedVersion: 0, action: 'arrive', containerIds: [], reason: '' };
    const result = await service.act(input, randomUUID());
    expect(find.mock.calls[0]).toEqual([client, key, true]);
    expect(find.mock.calls.slice(1)).toEqual([[client, key], [client, key]]);
    expect(result).toMatchObject({ call: { version: 1, arrived: true }, event: { action: 'arrive', actor: 'dispatcher', occurredAt: occurredAt.toISOString(), count: 0 } });
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
  });
  it('returns the original audit event for an idempotent replay without rereading cargo', async () => {
    const input: TerminalAction = { requestId: randomUUID(), callKey: key, expectedVersion: 0, action: 'depart', containerIds: [], reason: '' };
    const actor = randomUUID(), occurredAt = '2026-12-23T01:00:00.000Z';
    const client = { query: jest.fn(async (sql: string) => ({ rows: sql.startsWith('SELECT actor_id,payload,result,')
      ? [{ actor_id: actor, payload: input, result: { call: { key, version: 1, departed: true } }, occurredAt, actor: 'dispatcher' }] : [] })), release: jest.fn() };
    const service = new TerminalOperationsService(async () => client as any);
    const find = jest.spyOn(service as any, 'find');
    const result = await service.act(input, actor);
    expect(result.event).toMatchObject({ action: 'depart', occurredAt, actor: 'dispatcher' });
    expect(find).not.toHaveBeenCalled();
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
  });
});
