import { randomUUID } from 'crypto';
import { PoolClient } from 'pg';
import { TerminalAction, TerminalOperationsService } from './terminal.service';
import { departureSummary } from './terminal.model';
describe('departure confirmation reconciles unloaded cargo',()=>{
  const ids=[randomUUID(),randomUUID()];
  const call={key:'export:test',version:7,arrived:true,departed:false,exportVoyageId:randomUUID(),manifestIds:[],documentKeys:[],imports:[],
    exports:[{id:ids[0],export_booking_id:'booking',status:'Expected'},
      {id:ids[1],export_booking_id:'booking',status:'GateIn',gate_in_at:'2026-12-22T00:00:00Z'}]};
  const setup=()=>{
    const client={query:jest.fn(async(sql:string)=>({rows:sql.startsWith('SELECT * FROM terminal_vessel_calls WHERE')?[{version:7}]:[]})),release:jest.fn()};
    const service=new TerminalOperationsService(async()=>client as unknown as PoolClient);
    jest.spyOn(service as any,'find').mockResolvedValue(call);
    return {service,client};
  };
  const input=(extra:Partial<TerminalAction>={}):TerminalAction=>({requestId:randomUUID(),callKey:call.key,expectedVersion:7,action:'depart',containerIds:[],reason:'',...extra});
  it('counts zero loaded and identifies both unreceived and retained cargo',()=>{
    expect(departureSummary(call)).toEqual({total:2,loaded:0,unloaded:2,noArrival:1,retained:1});
  });
  it('requires explicit acknowledgement of the current unloaded count',async()=>{
    const {service,client}=setup();
    await expect(service.act(input(),randomUUID())).rejects.toThrow('2/2');
    expect(client.query.mock.calls.some(([sql])=>sql.includes('reconcile_export_departure'))).toBe(false);
  });
  it('rejects counts that became stale after an actual receipt',async()=>{
    const {service}=setup();
    await expect(service.act(input({departureAcknowledgement:{total:2,loaded:0,unloaded:2,noArrival:2,retained:0}}),randomUUID())).rejects.toThrow('Xác nhận lại');
  });
  it('reconciles all unloaded cargo in the same transaction before marking departure',async()=>{
    const {service,client}=setup();
    await service.act(input({departureAcknowledgement:departureSummary(call)}),randomUUID());
    const statements=client.query.mock.calls.map(([sql])=>sql);
    expect(statements.findIndex(sql=>sql.includes('reconcile_export_departure'))).toBeLessThan(statements.findIndex(sql=>sql.startsWith('UPDATE export_voyages SET')));
    expect(statements.at(-1)).toBe('COMMIT');
  });
  it('removes the old per-container exclusion operation at the service boundary',async()=>{
    const {service,client}=setup();
    await expect(service.act(input({action:'exclude',containerIds:[ids[0]],reason:'old client'}),randomUUID())).rejects.toThrow('đã được bỏ');
    expect(client.query).not.toHaveBeenCalled();
  });
});
