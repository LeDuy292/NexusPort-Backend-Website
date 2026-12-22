import { TerminalOperationsService } from './terminal.service';
describe('Overview read coalescing',()=>{
  it('returns compact cards without container cargo or berth data',async()=>{
    const client={query:jest.fn(),release:jest.fn()};
    const service=new TerminalOperationsService(jest.fn().mockResolvedValue(client) as any);
    const snapshot=jest.spyOn(service as any,'snapshot').mockResolvedValue({
      voyages:[{id:'v',vessel_name:'SHIP',voyage_number:'V01',etd:'2026-12-12T05:00:00Z'}],
      documents:[],manifests:[],containers:[],states:[{call_key:'export:v',arrived_at:'2026-12-12T01:00:00Z'}],
    });
    const result=await service.getOverview('2026-12-12');
    expect(snapshot).toHaveBeenCalledWith(client,true);
    expect(result.departures[0]).toMatchObject({summary:true,importsComplete:true,vesselName:'SHIP'});
    expect(result.departures[0]).not.toHaveProperty('imports');
    expect(result.departures[0]).not.toHaveProperty('exports');
    expect(result.departures[0]).not.toHaveProperty('berth');
  });
  it('shares simultaneous reads, retries errors and invalidates before actions',async()=>{
    const client={query:jest.fn().mockResolvedValue({rows:[]}),release:jest.fn()};
    const connect=jest.fn().mockResolvedValue(client);
    const service=new TerminalOperationsService(connect as any);
    const snapshot=jest.spyOn(service as any,'snapshot').mockResolvedValue({voyages:[],documents:[],manifests:[],containers:[],states:[]});
    await Promise.all([service.getOverview('2026-12-12'),service.getOverview('2026-12-12')]);
    expect(snapshot).toHaveBeenCalledTimes(1);
    await expect(service.act({requestId:'r',callKey:'missing',expectedVersion:0,action:'arrive',containerIds:[],reason:''},'actor')).rejects.toThrow();
    await service.getOverview('2026-12-12');
    expect(snapshot).toHaveBeenCalledTimes(3);
    snapshot.mockRejectedValueOnce(new Error('offline'));
    await expect(service.getOverview('2026-12-13')).rejects.toThrow('offline');
    await expect(service.getOverview('2026-12-13')).resolves.toHaveProperty('date','2026-12-13');
  });
});
