const {persistYardEir}=require('../src/modules/yard/persist-yard-eir');
const fixture=(positions)=>{
 const request={booking_code:'BK-IMP-TEST',container_id:'CMAU4012046',yard_slot:'C10.06.04.1',flow_step:3,status:'IN_PROGRESS',reload:jest.fn(),save:jest.fn()};
 const db={transaction:async callback=>callback({LOCK:{UPDATE:'UPDATE'}}),query:jest.fn(async(sql,options)=>{
  if(sql.includes('FROM bookings b JOIN booking_containers'))return [{booking_id:'booking',kind:'pickup',container_visit_id:'visit',declaration_id:'declaration',gate_in_at:new Date(),seal_number:'SEAL',gross_weight_kg:30000,plate:'43C-12345'}];
  if(sql.includes('pickup_actual_position'))return positions;
  if(sql.includes('INSERT INTO eir_transactions'))return [{id:'receipt',reference_no:'EIR-TEST',issued_at:new Date()}];
  throw Error('Unexpected SQL');
 })};
 return {request,db,input:{reference:'EIR-TEST',seal:'SEAL',truck:'43C-12345',payload:{},condition:'SOUND'}};
};
test('Pickup EIR records the current physical location even when the request carries an old manifest slot',async()=>{
 const {request,db,input}=fixture([{location:'A01.02.02.2',block:'A01',bay:2,row_no:2,tier:2}]);
 await persistYardEir(request,input,{sequelize:db,verifyEdo:async()=>({canGateOut:true})});
 const insert=db.query.mock.calls.find(([sql])=>sql.includes('INSERT INTO eir_transactions'));
 expect(insert[1].replacements.slot).toBe('A01.02.02.2');expect(request.yard_slot).toBe('A01.02.02.2');
});
test('Pickup EIR refuses to issue when no unique current physical position exists',async()=>{
 const {request,db,input}=fixture([]);
 await expect(persistYardEir(request,input,{sequelize:db,verifyEdo:async()=>({canGateOut:true})})).rejects.toThrow('vị trí thực tế');
 expect(db.query.mock.calls.some(([sql])=>sql.includes('INSERT INTO eir_transactions'))).toBe(false);expect(request.save).not.toHaveBeenCalled();
});
