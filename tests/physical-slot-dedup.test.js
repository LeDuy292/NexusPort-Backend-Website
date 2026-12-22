const {deduplicatePhysicalSlots}=require('../src/modules/yard/yard-layout');
test('physical inventory suppresses the same container in a stale planned block, preserving another container',()=>{
 const snapshot=deduplicatePhysicalSlots({slots:[
  {id:'a',physicalPositionId:'position',containerNumber:'CMAU4012046',status:'occupied'},
  {id:'c',containerNumber:'CMAU4012046',status:'occupied',containerId:'res-old'},
  {id:'other',containerNumber:'OTHER',status:'reserved'}
 ]});
 expect(snapshot.slots[0].status).toBe('occupied');expect(snapshot.slots[1]).toMatchObject({status:'empty',containerNumber:null});expect(snapshot.slots[2].status).toBe('reserved');
});
