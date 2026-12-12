import { TerminalOperationsService } from './terminal.service';
describe('Overview read coalescing',()=>{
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
