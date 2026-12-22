'use strict';
const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { fail } = require('../booking-dispatch/dispatch.policy');
const gateway = require('../yard/yard-shifting-charges');
const read = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
async function company(user) {
  const rows = await read('SELECT carrier_id FROM carrier_users WHERE user_id=:id', { id: user.id });
  if (rows.length !== 1) throw fail('Tài khoản chưa gắn với một công ty vận tải.', 403);
  return rows[0].carrier_id;
}
async function overview(cid, page = 1) {
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw fail('Trang không hợp lệ.', 422);
  const rep = { cid, offset: (page - 1) * 20 };
  const [payments, dwell, shifting, totals] = await Promise.all([
    read(`SELECT p.id,p.number,p.amount,p.status,p.created_at AS "createdAt",d.number AS "orderNumber",d.id AS "orderId"
      FROM eport_service_payments p JOIN eport_service_drafts d ON d.id=p.draft_id
      WHERE d.carrier_id=:cid ORDER BY p.created_at DESC,p.id LIMIT 21 OFFSET :offset`, rep),
    read(`SELECT d.gate_in_id AS id,b.booking_code AS code,d.vehicle_plate AS plate,d.entered_at AS "enteredAt",d.exited_at AS "exitedAt",
      d.deadline_at AS "deadlineAt",d.calculated_fee_vnd AS "originalAmount",COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd) AS amount,
      CASE WHEN d.adjusted_fee_vnd=0 THEN 'WAIVED' WHEN p.status='PAID' THEN 'PAID' WHEN d.revision=0 THEN 'REVIEW' ELSE 'UNPAID' END AS status,
      r.reason,p.paid_at AS "paidAt" FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id
      LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id
      LEFT JOIN vehicle_dwell_reviews r ON r.gate_in_id=d.gate_in_id AND r.revision=d.revision
      WHERE b.carrier_id=:cid AND d.calculated_fee_vnd>0 ORDER BY d.exited_at DESC,d.gate_in_id LIMIT 21 OFFSET :offset`, rep),
    read(`SELECT id,code,container_no AS plate,amount,status,created_at AS "exitedAt",reason,
      CASE WHEN source_key LIKE 'REEFER:%' OR code LIKE 'DN-%' THEN 'power'
           WHEN source_key LIKE 'DAMAGE:%' OR code LIKE 'HH-%' THEN 'damage' ELSE 'shifting' END AS "chargeKind"
      FROM yard_shifting_charges
      WHERE carrier_id=:cid ORDER BY created_at DESC,id LIMIT 21 OFFSET :offset`,rep),
    read(`SELECT COALESCE(sum(COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)) FILTER(WHERE d.revision>0 AND COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)>0 AND p.status IS DISTINCT FROM 'PAID'),0) AS "dwellUnpaid"
      FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id WHERE b.carrier_id=:cid`,rep),
  ]);
  return { payments: payments.slice(0,20), dwell: dwell.slice(0,20), shifting: shifting.slice(0,20), paymentHasNext: payments.length>20, extraHasNext: dwell.length>20||shifting.length>20, totals:totals[0] };
}
async function payment(user,id) {
  if(!uuid.test(id)) throw fail('Mã phí không hợp lệ.',422);
  const cid=await company(user);
  if(!gateway.payosReady()) throw fail('PayOS chưa được cấu hình.',503);
  return sequelize.transaction(async transaction=>{
    const [d]=await read(`SELECT d.*,b.carrier_id FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id
      WHERE d.gate_in_id=:id AND b.carrier_id=:cid FOR UPDATE OF d`,{id,cid},transaction);
    if(!d)throw fail('Không tìm thấy khoản phí.',404);
    const amount=Number(d.adjusted_fee_vnd ?? d.calculated_fee_vnd);
    if(!d.exited_at||d.revision===0||amount<=0)throw fail('Khoản phí chưa xác nhận hoặc đã miễn.',409);
    await sequelize.query(`INSERT INTO carrier_dwell_payments(gate_in_id,amount) VALUES(:id,:amount) ON CONFLICT DO NOTHING`,{replacements:{id,amount},transaction});
    let [p]=await read('SELECT * FROM carrier_dwell_payments WHERE gate_in_id=:id FOR UPDATE',{id},transaction);
    if(Number(p.amount)!==amount)throw fail('Số tiền không khớp, cần đối soát.',409);
    if(p.status==='PAID')return {status:'PAID'};
    if(p.checkout_url){
      const info=await gateway.payosCall('GET',`/v2/payment-requests/${p.order_code}`);
      if(info.status==='PAID'){
        if(Number(info.amountPaid)!==amount)throw fail('Giao dịch cần đối soát số tiền.',409);
        await sequelize.query("UPDATE carrier_dwell_payments SET status='PAID',paid_at=now(),bank_reference=:ref WHERE gate_in_id=:id",{replacements:{id,ref:info.transactions?.[0]?.reference||String(p.order_code)},transaction});
        return {status:'PAID'};
      }
      if(!['CANCELLED','EXPIRED'].includes(info.status))return {checkoutUrl:p.checkout_url,status:'PENDING'};
      [p]=await read("UPDATE carrier_dwell_payments SET order_code=nextval('carrier_dwell_payment_code_seq'),checkout_url=NULL WHERE gate_in_id=:id RETURNING *",{id},transaction);
    }
    const cfg={...gateway.payosConfig(),...paymentReturnUrls('dwell',id)},description=`LUU TRU ${p.order_code}`.slice(0,25);
    const signature=crypto.createHmac('sha256',cfg.checksum).update(`amount=${amount}&cancelUrl=${cfg.cancelUrl}&description=${description}&orderCode=${p.order_code}&returnUrl=${cfg.returnUrl}`).digest('hex');
    const info=await gateway.payosCall('POST','/v2/payment-requests',{orderCode:Number(p.order_code),amount,description,returnUrl:cfg.returnUrl,cancelUrl:cfg.cancelUrl,signature});
    if(!info.checkoutUrl)throw fail('Chưa nhận được liên kết thanh toán.',502);
    await sequelize.query("UPDATE carrier_dwell_payments SET checkout_url=:url,status='PENDING' WHERE gate_in_id=:id",{replacements:{id,url:info.checkoutUrl},transaction});
    return {checkoutUrl:info.checkoutUrl,status:'PENDING'};
  });
}
function paymentReturnUrls(kind,id) {
  const url=new URL('/carrier-billing',gateway.payosConfig().returnUrl);
  url.searchParams.set('tab','extra');url.searchParams.set('paymentKind',kind);url.searchParams.set('paymentId',id);
  return {returnUrl:url.href,cancelUrl:url.href};
}
async function syncPayment(user,id) {
  if(!uuid.test(id))throw fail('Mã phí không hợp lệ.',422);
  const cid=await company(user);
  const [p]=await read(`SELECT p.* FROM carrier_dwell_payments p JOIN vehicle_dwell_visits d ON d.gate_in_id=p.gate_in_id
    JOIN bookings b ON b.id=d.booking_id WHERE p.gate_in_id=:id AND b.carrier_id=:cid`,{id,cid});
  if(!p)throw fail('Không tìm thấy giao dịch.',404);
  if(p.status==='PAID')return {status:'PAID'};
  if(!p.checkout_url)return {status:'PENDING'};
  const info=await gateway.payosCall('GET',`/v2/payment-requests/${p.order_code}`);
  if(info.status==='PAID'){
    if(Number(info.amountPaid)!==Number(p.amount))throw fail('Giao dịch chưa khớp số tiền.',409);
    await sequelize.query(`UPDATE carrier_dwell_payments SET status='PAID',paid_at=COALESCE(paid_at,now()),bank_reference=:ref
      WHERE gate_in_id=:id AND order_code=:orderCode AND status<>'PAID'`,{replacements:{id,orderCode:p.order_code,ref:info.transactions?.[0]?.reference||String(p.order_code)}});
    const [settled]=await read('SELECT status FROM carrier_dwell_payments WHERE gate_in_id=:id',{id});
    if(settled?.status!=='PAID')throw fail('Giao dịch vừa thay đổi. Vui lòng kiểm tra lại.',409);
    return {status:'PAID'};
  }
  return {status:['CANCELLED','EXPIRED'].includes(info.status)?'CANCELLED':'PENDING'};
}
async function receipt(user,kind,id) {
  if(!uuid.test(id)||!['gate','dwell','shifting'].includes(kind))throw fail('Phiếu thanh toán không hợp lệ.',422);
  const cid=await company(user);
  const rep={id,cid};
  const [buyer]=await read('SELECT company_name AS name,tax_code AS "taxCode",address FROM carriers WHERE id=:cid',{cid});
  let rows;
  if(kind==='gate') rows=await read(`SELECT p.id,p.number AS code,d.number AS "bookingCode",'Thanh toán lịch cổng / đơn dịch vụ' AS title,
    p.amount,p.amount AS "originalAmount",p.status,p.created_at AS "createdAt",
    CASE WHEN p.status='SUCCEEDED' THEN p.updated_at END AS "paidAt",p.bank_reference AS reference
    FROM eport_service_payments p JOIN eport_service_drafts d ON d.id=p.draft_id WHERE p.id=:id AND d.carrier_id=:cid`,rep);
  if(kind==='dwell') rows=await read(`SELECT d.gate_in_id AS id,b.booking_code AS code,b.booking_code AS "bookingCode",d.vehicle_plate AS plate,
    'Quá giờ lưu trú' AS title,d.calculated_fee_vnd AS "originalAmount",COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd) AS amount,
    CASE WHEN d.adjusted_fee_vnd=0 THEN 'WAIVED' WHEN p.status='PAID' THEN 'PAID' WHEN d.revision=0 THEN 'REVIEW' ELSE 'UNPAID' END AS status,
    d.entered_at AS "enteredAt",d.deadline_at AS "deadlineAt",d.exited_at AS "exitedAt",d.exited_at AS "createdAt",
    GREATEST(0,ceil(extract(epoch FROM d.exited_at-d.deadline_at)/60)) AS "overdueMinutes",
    d.rate_vnd AS "rateVnd",p.paid_at AS "paidAt",p.bank_reference AS reference,r.reason
    FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id
    LEFT JOIN vehicle_dwell_reviews r ON r.gate_in_id=d.gate_in_id AND r.revision=d.revision
    WHERE d.gate_in_id=:id AND b.carrier_id=:cid AND d.calculated_fee_vnd>0`,rep);
  if(kind==='shifting')rows=await read(`SELECT id,code,booking_code AS "bookingCode",container_no AS plate,
    CASE WHEN source_key LIKE 'DAMAGE:%' OR code LIKE 'HH-%' THEN 'Phí hư hỏng container' ELSE 'Phí đảo container' END AS title,
    amount,amount AS "originalAmount",status,reason,created_at AS "createdAt",paid_at AS "paidAt",payment_ref AS reference
    FROM yard_shifting_charges WHERE id=:id AND carrier_id=:cid`,rep);
  if(!rows?.[0])throw fail('Không tìm thấy phiếu thanh toán.',404);
  return { ...rows[0],number:`PT-${kind.toUpperCase()}-${id}`,buyer,
    notice:'PHIẾU THANH TOÁN DEMO — Không thay thế hóa đơn điện tử hoặc chứng từ thuế. Không kê khai VAT trên phiếu này.' };
}
module.exports={company,overview,payment,read,receipt,syncPayment,paymentReturnUrls};
