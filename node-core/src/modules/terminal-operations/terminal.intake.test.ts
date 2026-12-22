import { TerminalOperationsService, TerminalAction } from './terminal.service';

describe('Dispatcher intake and loading action boundaries',()=>{
  const action=(type:TerminalAction['action']):TerminalAction=>({requestId:'request',callKey:'test',expectedVersion:0,action:type,containerIds:['container'],reason:''});
  const setup=()=>{
    const client={query:jest.fn(async(sql:string):Promise<any>=>({rows:sql.startsWith('SELECT * FROM terminal_vessel_calls WHERE')?[{version:0}]:[]})),release:jest.fn()};
    const call={key:'test',arrived:true,departed:false,loadingAllowed:false,exports:[{id:'container',active:true}],imports:[{dischargeStatus:'PENDING'}]};
    const service=new TerminalOperationsService(async()=>client as any);
    jest.spyOn(service as any,'find').mockResolvedValue(call);
    return {service,client};
  };
  it('rejects direct loading before import discharge is complete',async()=>{
    const {service,client}=setup();
    await expect(service.act(action('load'),'actor')).rejects.toThrow('dỡ toàn bộ');
    expect(client.query.mock.calls.some(([sql])=>sql.includes("SET status='Loaded'"))).toBe(false);
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
  });
  it('records intake reconciliation as a versioned, replay-safe action',async()=>{
    const {service,client}=setup();
    await service.act(action('receive'),'actor');
    expect(client.query).toHaveBeenCalledWith('SELECT reconcile_export_intake($1,$2)',['container','actor']);
    expect(client.query.mock.calls.some(([sql])=>sql.startsWith('INSERT INTO terminal_vessel_events'))).toBe(true);
    expect(client.query).toHaveBeenCalledWith('COMMIT');
  });
  it('rolls back the whole action when intake evidence fails validation',async()=>{
    const {service,client}=setup();
    client.query.mockImplementation(async(sql:string)=>{
      if(sql.startsWith('SELECT reconcile_export_intake'))throw Object.assign(new Error('Cần đối soát lượt tiếp nhận'),{code:'23514'});
      return {rows:sql.startsWith('SELECT * FROM terminal_vessel_calls WHERE')?[{version:0}]:[]};
    });
    await expect(service.act(action('receive'),'actor')).rejects.toThrow('Cần đối soát');
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.query.mock.calls.some(([sql])=>sql.startsWith('INSERT INTO terminal_vessel_events'))).toBe(false);
  });
});
