'use strict';
const fail = message => Object.assign(new Error(message), {statusCode:409});

// Yard completion authorizes travel to the exit; only a physical Gate Out ends
// the stay and issues its final receipt. All preparation writes commit together.
async function prepareYardExit(request, input, dependencies) {
  const {sequelize, syncReadyForGateOut, releaseYardSlotForGatedOutContainer, verifyEdo, emitYardFlowStepUpdated} = dependencies;
  return sequelize.transaction(async transaction => {
    await request.reload({transaction,lock:transaction.LOCK.UPDATE});
    const data = () => ({
      containerId:request.container_id,truckPlate:request.truck_plate,driverName:request.driver_name,
      gateName:input.gateName,preparedAt:request.released_at,passageConfirmed:false,gatedOutAt:null,
      status:'READY_FOR_GATE_OUT',eirReferenceNo:input.eirReferenceNo || null,yardRequest:request.toJSON(),
    });
    if (request.status === 'COMPLETED') {
      const [previous] = await sequelize.query('SELECT booking_type::text AS kind FROM bookings WHERE upper(booking_code)=:code',
        {replacements:{code:String(request.booking_code||'').trim().toUpperCase()},type:'SELECT',transaction});
      if (!previous) throw fail('Chưa xác định booking của lần giao nhận đã hoàn tất.');
      const isDropoff=previous.kind==='dropoff';
      return {success:true,message:'Bãi đã hoàn tất giao nhận; kiểm tra trạng thái qua cổng tại cổng ra.',data:{...data(),isDropoff,containerStaysInYard:isDropoff}};
    }
    if (request.status !== 'READY_FOR_GATE_OUT' || Number(request.flow_step) < 4) throw fail('Chưa hoàn tất nâng container và phát hành EIR để chuẩn bị ra cổng.');
    const [booking] = await sequelize.query(`SELECT b.id,b.booking_type::text AS booking_type FROM bookings b
      WHERE upper(b.booking_code)=:code
      AND EXISTS(SELECT 1 FROM booking_containers bc JOIN containers c ON c.id=bc.container_id
        WHERE bc.booking_id=b.id AND upper(c.container_no)=:container)
      AND EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=b.id AND g.gate_type='gate_in' AND g.status='completed'
        AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=b.id AND x.gate_type='gate_out'
          AND x.status='completed' AND x.checked_at>=g.checked_at))
      FOR UPDATE OF b`, {replacements:{code:String(request.booking_code||'').trim().toUpperCase(),container:request.container_id.toUpperCase()},type:'SELECT',transaction});
    if (!booking) throw fail('Chưa có lượt Gate In đang hoạt động đúng booking và container để hoàn tất giao nhận.');
    const isDropoff=booking.booking_type==='dropoff';
    if (!isDropoff) {
      let edo;
      try { edo=await verifyEdo(request.container_id, {transaction,bookingId:booking.id}); }
      catch { throw fail('Chưa xác minh được e-D/O. Vui lòng kiểm tra lại trước khi cho xe ra cổng.'); }
      if (!edo?.canGateOut) throw fail(edo?.reason || 'Lệnh e-D/O không còn cho phép giao container.');
    }
    await syncReadyForGateOut(request.container_id,input.gateId,input.userId,input.eirReferenceNo,request.booking_code,transaction);
    if (!isDropoff) await releaseYardSlotForGatedOutContainer(request.container_id,request.yard_slot,transaction);
    request.status='COMPLETED'; // Completion of the yard request, not vehicle passage.
    request.flow_step=5;
    request.slot_status=isDropoff?'Occupied':'Available';
    request.released_at=new Date();
    request.note='Bãi đã hoàn tất giao nhận. Xe di chuyển đến cổng ra; chuyến chỉ hoàn thành sau Gate Out thực tế.';
    await request.save({transaction});
    const result={...data(),isDropoff,containerStaysInYard:isDropoff};
    transaction.afterCommit(()=>emitYardFlowStepUpdated({...result,id:request.id,requestId:request.id,flowStep:5,flow_step:5}));
    return {success:true,message:request.note,data:result};
  });
}
module.exports={prepareYardExit};
