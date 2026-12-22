import { berthAvailability, buildCalls, instant, overview, readiness, Snapshot, vnDay } from './terminal.model';
const empty = (): Snapshot => ({ voyages: [],documents: [],manifests: [],containers: [],states: [] });
const voyage = { id: 'v1',vessel_name: 'SHIP A',voyage_number: '026E',etd: '2026-12-11T16:30:00Z',eta: '2026-12-13T03:00:00Z',version: 1,status: 'Scheduled' };
const ready = { id: 'c1',export_booking_id: 'b1',voyage_id: 'v1',container_no: 'MSCU6639871',status: 'GateIn',active: true,gate_in_at: '2026-12-10T00:00Z',port_status: 'Accepted',customs_cleared: true,vgm_kg: 20000,seal_number: 'S1',visit_id: 'visit1',position_id: 'p1',visit_status: 'active',physical_status: 'in_yard',booking_status: 'GateIn' };
describe('Terminal daily overview and readiness', () => {
  it('keeps import/export manifests and container lists isolated for each call', () => {
    const manifests = [
      { id:'mi',payload:{vesselName:'SHIP A',voyageNumber:'026E',direction:'IMPORT',containers:[{containerNumber:'IMPORT1'}]} },
      { id:'me',payload:{vesselName:'SHIP A',voyageNumber:'026E',direction:'EXPORT',containers:[{containerNumber:'EXPORT1'}]} },
      { id:'mb',payload:{vesselName:'SHIP B',voyageNumber:'026E',direction:'EXPORT',containers:[{containerNumber:'OTHER1'}]} },
    ];
    const calls = buildCalls({...empty(),voyages:[voyage],manifests});
    expect(calls[0].importManifestIds).toEqual(['mi']); expect(calls[0].exportManifestIds).toEqual(['me']);
    expect(calls[0].imports.map((c: any) => c.containerNumber)).toEqual(['IMPORT1']);
    expect(calls[0].exports.map((c: any) => c.containerNumber)).toEqual(['EXPORT1']);
    expect(calls[1].importManifestIds).toEqual([]); expect(calls[1].exports[0].containerNumber).toBe('OTHER1');
  });
  it('uses Vietnam midnight for dates and parses local timestamps independent of host timezone', () => {
    expect(vnDay('2026-12-10T17:00:00Z')).toBe('2026-12-11');
    expect(vnDay('2026-12-11T17:00:00Z')).toBe('2026-12-12');
    expect(instant('2026-12-11 08:30')).toBe('2026-12-11T01:30:00.000Z');
    expect(instant('not a date')).toBeNull();
  });
  it('does not treat destination ETA as arrival at this terminal', () => {
    const calls = buildCalls({ ...empty(),voyages: [voyage] });
    expect(calls[0].eta).toBeNull();
    expect(overview(calls,'2026-12-10').arrivals).toHaveLength(0);
    // From terminal ETD onward it is an overdue call, independently of destination ETA.
    expect(overview(calls,'2026-12-12').arrivals).toHaveLength(1);
    expect(overview(calls,'2026-12-11').departures).toHaveLength(0);
  });
  it('groups matching voyage and manifest sources, retaining distinct ships with the same number', () => {
    const data = empty(); data.voyages = [voyage];
    data.documents = [{ doc_key: 'doc1',data: { vesselName: 'ship a',voyageNumber: '026e',eta: '2026-12-11 06:00',status: 'BERTHED' } }];
    data.manifests = [1,2].map(i => ({ id: `m${i}`,payload: { vesselName: 'SHIP A',voyageNumber: '026E',direction: 'IMPORT',bills: [{ blNumber: 'BL1',containers: [{containerNumber:'MSCU6639871',dischargeStatus:'IN_YARD'}] }] } }));
    data.manifests.push({ id:'m3',payload:{ vesselName:'SHIP B',voyageNumber:'026E',direction:'IMPORT',containers:[] } });
    const calls=buildCalls(data);
    expect(calls).toHaveLength(2); expect(calls[0].imports).toHaveLength(1); expect(calls[0].manifestIds).toHaveLength(2);
    expect(overview(calls,'2026-12-11').totals).toMatchObject({arrivals:1,arrived:1,imports:1,inYard:1});
  });
  it('uses official export records before post-departure manifests and counts each box once', () => {
    const data={ ...empty(),voyages:[voyage],containers:[{...ready,status:'Loaded',loaded_at:'2026-12-11T01:00:00Z'}],states:[{call_key:'export:v1',departed_at:'2026-12-11T02:00:00Z'}],manifests:[{id:'m1',payload:{vesselName:'SHIP A',voyageNumber:'026E',direction:'EXPORT',containers:[{containerNumber:'MSCU6639871'}]}}] };
    const call=buildCalls(data)[0]; expect(call.counts).toMatchObject({exports:1,loaded:1}); expect(call.exports[0].loadingStatus).toBe('DEPARTED');
  });
  it('shows actual arrivals on a delayed day without losing the original planned date', () => {
    const data={...empty(),documents:[{doc_key:'d1',data:{vesselName:'SHIP A',voyageNumber:'026I',eta:'2026-12-10 23:00'}}],states:[{call_key:'voyage:d1',arrived_at:'2026-12-11T01:00:00Z',version:1}]};
    expect(overview(buildCalls(data),'2026-12-10').departures).toHaveLength(1);
    expect(overview(buildCalls(data),'2026-12-11').departures).toHaveLength(1);
  });
  it('requires exact active yard visit, port acceptance, VGM, customs and actual arrival', () => {
    expect(readiness(ready,true,false)).toBeNull();
    expect(readiness({...ready,position_id:null},true,false)).toMatch('lượt tiếp nhận');
    expect(readiness({...ready,visit_status:'completed'},true,false)).not.toBeNull();
    expect(readiness({...ready,customs_cleared:false},true,false)).toBe('Chưa thông quan');
    expect(readiness({...ready,port_status:'Pending'},true,false)).not.toBeNull();
    expect(readiness({...ready,vgm_kg:0},true,false)).not.toBeNull();
    expect(readiness(ready,false,false)).toMatch('cập cảng');
    expect(readiness(ready,true,true)).toMatch('rời cảng');
  });
  it('does not automatically load a declared or excluded box', () => {
    const data={...empty(),voyages:[voyage],containers:[{...ready,status:'Expected'},{...ready,id:'c2',container_no:'MSCU6639887',status:'Excluded',active:false}]};
    const call=buildCalls(data)[0]; expect(call.counts).toMatchObject({exports:2,loaded:0,excluded:1,ready:0});
  });
  it('does not attach ambiguous manifests to one of two owners with matching ship/voyage names', () => {
    const data={...empty(),voyages:[voyage,{...voyage,id:'v2'}],manifests:[{id:'m1',payload:{vesselName:'SHIP A',voyageNumber:'026E',direction:'EXPORT',containers:[{containerNumber:'MSCU6639871'}]}}]};
    const calls=buildCalls(data); expect(calls).toHaveLength(3); expect(calls[0].exports).toHaveLength(0); expect(calls[2].exportVoyageId).toBeNull();
  });
  it('keeps overdue export calls visible until departure and retains loaded cargo after departure', () => {
    const data={...empty(),voyages:[voyage],containers:[ready],states:[{call_key:'export:v1',arrived_at:'2026-12-11T01:00:00Z'}]};
    let calls=buildCalls(data);
    expect(overview(calls,'2026-12-12').departures).toHaveLength(1);
    expect(overview(calls,'2026-12-10').departures).toHaveLength(0);
    data.containers=[{...ready,status:'Loaded',active:false}];
    data.states=[{call_key:'export:v1',arrived_at:'2026-12-11T01:00:00Z',departed_at:'2026-12-12T02:00:00Z'} as any];
    calls=buildCalls(data);
    expect(overview(calls,'2026-12-12').departures[0].exports).toHaveLength(1);
    expect(overview(calls,'2026-12-12').arrivals.map(c=>c.key)).toEqual(['export:v1']);
    expect(calls[0].exports[0].loadingStatus).toBe('DEPARTED');
    expect(overview(calls,'2026-12-13').departures).toHaveLength(0);
  });
  it('puts export-only calls on arrivals using terminal ETD when no local ETA exists', () => {
    const calls = buildCalls({...empty(), voyages:[voyage], containers:[ready]});
    const board = overview(calls,'2026-12-11');
    expect(board.arrivals.map(c => c.key)).toEqual(['export:v1']);
    expect(board.departures).toEqual([]);
    expect(overview(calls,'2026-12-12').arrivals).toHaveLength(1);
  });
  it('carries unfinished import work forward and then exposes manual departure without exports or ETD', () => {
    const data = {...empty(), manifests:[{id:'mi',payload:{vesselName:'IMPORT SHIP',voyageNumber:'I01',eta:'2026-12-10 08:00',direction:'IMPORT',containers:[{containerNumber:'I1',dischargeStatus:'PENDING'}]}}], states:[{call_key:'manifest:mi',arrived_at:'2026-12-10T02:00:00Z'}]};
    let calls = buildCalls(data);
    expect(overview(calls,'2026-12-12').arrivals).toHaveLength(1);
    expect(overview(calls,'2026-12-12').departures).toHaveLength(0);
    data.manifests[0].payload.containers[0].dischargeStatus = 'GATED_OUT';
    calls = buildCalls(data);
    expect(calls[0].counts.inYard).toBe(1);
    expect(overview(calls,'2026-12-12').departures).toHaveLength(1);
    data.states[0] = {...data.states[0], departed_at:'2026-12-12T02:00:00Z'} as any;
    calls = buildCalls(data);
    expect(overview(calls,'2026-12-12').departures).toHaveLength(1);
    expect(overview(calls,'2026-12-13').arrivals).toHaveLength(0);
    expect(overview(calls,'2026-12-13').departures).toHaveLength(0);
  });
  it('counts berth occupancy across days and releases a place only after departure', () => {
    const calls = buildCalls({...empty(), documents:Array.from({length:6},(_,i)=>({doc_key:`d${i}`,data:{vesselName:`SHIP ${i}`,voyageNumber:'V01',eta:'2026-12-01',status:i<5?'BERTHED':'SCHEDULED'}}))});
    expect(berthAvailability(calls)).toEqual({capacity:5,occupied:5,available:0});
    expect(overview(calls,'2026-12-12').berths.occupied).toBe(5);
    calls[0].departed = true;
    expect(berthAvailability(calls)).toEqual({capacity:5,occupied:4,available:1});
  });
  it.each(['export-only','import-only','mixed'])('retains %s arrival history while unlocking the next stage', kind => {
    const data: Snapshot = { ...empty(), voyages:[voyage],
      containers: kind === 'import-only' ? [] : [ready],
      manifests: kind === 'export-only' ? [] : [{id:'mi',payload:{vesselName:'SHIP A',voyageNumber:'026E',direction:'IMPORT',containers:[{containerNumber:'IMPORT1',dischargeStatus:'PENDING'}]}}] };
    let calls = buildCalls(data), board = overview(calls,'2026-12-11');
    expect(board.arrivals.map(c=>c.key)).toEqual(['export:v1']);
    expect(board.departures).toEqual([]);
    data.states = [{call_key:'export:v1',arrived_at:'2026-12-11T01:00:00Z'}];
    calls = buildCalls(data); board = overview(calls,'2026-12-11');
    expect(calls[0].loadingAllowed).toBe(kind === 'export-only');
    expect(board.arrivals).toHaveLength(1);
    expect(board.departures).toHaveLength(kind === 'export-only' ? 1 : 0);
    if (kind === 'mixed') expect(calls[0].exports[0].blockedReason).toMatch('dỡ toàn bộ');
    if (data.manifests.length) data.manifests[0].payload.containers[0].dischargeStatus = 'IN_YARD';
    board = overview(buildCalls(data),'2026-12-11');
    expect(board.arrivals).toHaveLength(1); expect(board.departures).toHaveLength(1);
    expect(board.totals.imports).toBe(kind === 'export-only' ? 0 : 1);
  });
  it('shows every missing condition and distinguishes physical presence from export receipt', () => {
    const call = buildCalls({...empty(),voyages:[voyage],containers:[{...ready,status:'Expected',gate_in_at:null,visit_id:null,position_id:null,customs_cleared:false}],states:[{call_key:'export:v1',arrived_at:'2026-12-11T01:00:00Z'}]})[0];
    expect(call.exports[0].blockedReasons).toEqual([
      'Container đang trong bãi nhưng chưa đồng bộ lượt tiếp nhận với hồ sơ xuất chuyến này',
      'Chưa thông quan','Chưa hạ bãi đúng lượt tiếp nhận',
    ]);
    expect(call.counts.ready).toBe(0);
  });
});
