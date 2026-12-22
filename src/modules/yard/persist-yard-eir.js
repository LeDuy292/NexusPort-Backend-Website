'use strict';
const fail=message=>Object.assign(new Error(message),{statusCode:409});
const normalized=value=>String(value||'').trim().toUpperCase();
const plate=value=>normalized(value).replace(/[^A-Z0-9]/g,'');

async function persistYardEir(request,input,{sequelize,verifyEdo}) {
 return sequelize.transaction(async transaction=>{
  await request.reload({transaction,lock:transaction.LOCK.UPDATE});
  if(Number(request.flow_step)>=4||['READY_FOR_GATE_OUT','COMPLETED'].includes(request.status))throw fail('Phiếu EIR của yêu cầu này đã phát hành; không được phát hành lại.');
  if(Number(request.flow_step)<3)throw fail('Chưa hoàn tất nâng container để đối soát và phát hành EIR.');
  const sources=await sequelize.query(`SELECT b.id AS booking_id,b.booking_type::text AS kind,bc.container_visit_id,bc.declaration_id,
    v.started_at,v.bl_booking_no,d.gross_weight_kg,d.seal_number,d.load_status,d.customer_name,
    car.company_name,COALESCE(t.plate_number,b.vehicle_plate) AS plate,
    ct.code AS type_code,ct.description AS type_description,
    (SELECT max(g.checked_at) FROM gate_transactions g WHERE g.booking_id=b.id AND g.gate_type='gate_in' AND g.status='completed'
      AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=b.id AND x.gate_type='gate_out' AND x.status='completed' AND x.checked_at>=g.checked_at)) AS gate_in_at
    FROM bookings b JOIN booking_containers bc ON bc.booking_id=b.id JOIN containers c ON c.id=bc.container_id
    JOIN container_visits v ON v.id=bc.container_visit_id AND v.container_id=c.id
    JOIN container_declarations d ON d.id=bc.declaration_id AND d.carrier_id=b.carrier_id
    JOIN carriers car ON car.id=b.carrier_id JOIN container_types ct ON ct.id=c.container_type_id
    LEFT JOIN trucks t ON t.id=b.truck_id
    WHERE upper(b.booking_code)=:code AND upper(c.container_no)=:container AND v.visit_status='active'
    FOR UPDATE OF b,v`,{replacements:{code:normalized(request.booking_code),container:normalized(request.container_id)},type:'SELECT',transaction});
  if(sources.length!==1||!sources[0].gate_in_at)throw fail('Chưa xác định đúng lượt Gate In và khai báo của container để phát hành EIR.');
  const source=sources[0];
  if(!source.seal_number||normalized(input.seal)!==normalized(source.seal_number))throw fail('Số seal kiểm tra không khớp khai báo của đúng lượt container.');
  if(!Number.isFinite(Number(source.gross_weight_kg))||Number(source.gross_weight_kg)<=0)throw fail('Khai báo của lượt hàng thiếu trọng lượng hợp lệ; chưa thể phát hành EIR.');
  if(plate(input.truck)!==plate(source.plate))throw fail('Biển số kiểm tra không khớp xe của booking.');
  let edo=null;
  if(source.kind!=='dropoff'){
   const positions=await sequelize.query('SELECT * FROM pickup_actual_position(:booking,:number)',
    {replacements:{booking:request.booking_code,number:request.container_id},type:'SELECT',transaction});
   if(positions.length!==1)throw fail('Chưa xác định duy nhất vị trí thực tế của đúng lượt Pickup để phát hành EIR.');
   const actual=positions[0];
   request.yard_slot=actual.location;request.yard_block=actual.block;
   request.yard_bay=String(actual.bay).padStart(2,'0');request.yard_row=String(actual.row_no).padStart(2,'0');request.yard_tier=String(actual.tier);
   const verified=await verifyEdo(request.container_id,{transaction,bookingId:source.booking_id});
   if(!verified?.canGateOut)throw fail(verified?.reason||'e-D/O chưa cho phép giao container.');
   edo=verified.edo;
  }
  const payload={...input.payload,eDoNo:edo?.edoNumber||null,eDoValidUntil:edo?.validUntil||null,
   sourceBookingId:source.booking_id,sourceDeclarationId:source.declaration_id,sourceVisitId:source.container_visit_id,
   blNumber:source.bl_booking_no,grossWeightKg:Number(source.gross_weight_kg),passageConfirmed:false};
  const [receipt]=await sequelize.query(`INSERT INTO eir_transactions(id,reference_no,container_visit_id,declaration_id,activity,eir_status,
    terminal_code,terminal_name,customer_name,location_code,check_in_at,bl_booking_no,load_status,container_type_description,
    cargo_type_description,gross_weight_kg,sound_damage_code,remark,transport_company_name,plate_number,
    empty_return_place,terminal_signatory,transportation_signatory,raw_payload,source_system,issued_at,created_at,updated_at)
    VALUES(gen_random_uuid(),:reference,:visit,:declaration,'out','issued','TIEN_SA','CẢNG QUỐC TẾ TIÊN SA - ĐÀ NẴNG',
      :customer,:slot,:gateIn,:bl,:load,:type,:cargo,:weight,:condition,:remark,:company,:plate,:depot,:terminalSign,:driverSign,
      CAST(:payload AS jsonb),'yard_inspection',now(),now(),now()) RETURNING id,reference_no,issued_at`,
    {replacements:{reference:input.reference,visit:source.container_visit_id,declaration:source.declaration_id,
      customer:source.customer_name||source.company_name,slot:request.yard_slot||null,gateIn:source.gate_in_at,
      bl:source.bl_booking_no||null,load:source.load_status,type:source.type_description||source.type_code,
      cargo:request.cargo_type||null,weight:source.gross_weight_kg,condition:input.hasDamage?'DAMAGED':'SOUND',
      remark:input.remarks||null,company:source.company_name,plate:source.plate,depot:input.depot||edo?.pickupDepot||null,
      terminalSign:input.terminalSign||null,driverSign:input.driverSign||null,payload:JSON.stringify(payload)},type:'SELECT',transaction});
  if(!receipt?.id)throw fail('Chưa lưu được phiếu EIR. Yêu cầu giao nhận chưa được chuyển trạng thái.');
  request.flow_step=4;request.status='READY_FOR_GATE_OUT';request.verified_container_id=true;request.verified_seal=true;
  request.verified_no_damage=!input.hasDamage;request.condition=input.condition;request.seal_number=input.seal;
  request.loaded_at=new Date();request.verified_at=new Date();request.verified_by=input.userId||null;
  request.note=`Đã phát hành phiếu kiểm tra EIR ${input.reference}. Chờ hoàn tất tại bãi và qua cổng ra.`;
  await request.save({transaction});
  return {receipt,payload,deliveryOrder:edo?{do_number:edo.edoNumber,valid_until:edo.validUntil}:null};
 });
}
module.exports={persistYardEir};
