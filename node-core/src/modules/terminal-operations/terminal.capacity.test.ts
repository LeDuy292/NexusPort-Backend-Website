import { TerminalOperationsService, TerminalAction } from './terminal.service';

describe('Terminal berth capacity enforcement', () => {
  const input: TerminalAction = { requestId:'request',callKey:'voyage:waiting',expectedVersion:0,action:'arrive',containerIds:[],reason:'' };
  const setup = (occupied: number) => {
    const client = { query:jest.fn(async (sql: string) => ({rows:sql.startsWith('SELECT * FROM terminal_vessel_calls WHERE') ? [{version:0}] : []})),release:jest.fn() };
    const service = new TerminalOperationsService(jest.fn().mockResolvedValue(client) as any);
    jest.spyOn(service as any,'snapshot').mockResolvedValue({voyages:[],containers:[],manifests:[],states:[],documents:[
      ...Array.from({length:occupied},(_,i)=>({doc_key:`busy${i}`,data:{vesselName:`BUSY ${i}`,voyageNumber:'V01',status:'OPERATING',eta:'2026-01-01'}})),
      {doc_key:'waiting',data:{vesselName:'WAITING',voyageNumber:'V02',status:'SCHEDULED'}},
    ]});
    return {service,client};
  };
  it('rejects a sixth arrival without writing arrival or audit events', async () => {
    const {service,client} = setup(5);
    await expect(service.act(input,'actor')).rejects.toThrow('Đã đủ 5 tàu');
    const statements = client.query.mock.calls.map(([sql])=>sql);
    expect(statements).toContain('ROLLBACK');
    expect(statements.some(sql=>sql.includes('SET arrived_at=now()'))).toBe(false);
    expect(statements.some(sql=>sql.startsWith('INSERT INTO terminal_vessel_events'))).toBe(false);
    expect(client.query.mock.calls[1]).toEqual(['SELECT pg_advisory_xact_lock(hashtext($1))',['terminal-berth-capacity']]);
  });
  it('allows arrival when a berth has been released', async () => {
    const {service,client} = setup(4);
    await service.act(input,'actor');
    expect(client.query.mock.calls.some(([sql])=>sql.includes('SET arrived_at=now()'))).toBe(true);
    expect(client.query).toHaveBeenCalledWith('COMMIT');
  });
});
