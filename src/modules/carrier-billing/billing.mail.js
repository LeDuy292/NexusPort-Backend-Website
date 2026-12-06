'use strict';
const {sequelize}=require('../../config/database');
const {read,nextMonthly}=require('./billing.service');
const {deliverMail}=require('../../utils/mailer');
let running=false;
async function run(){
 if(running)return;running=true;
 try{
 const due=await read('SELECT carrier_id FROM carrier_billing_mail WHERE enabled AND next_at<=now() LIMIT 50');
 for(const row of due){
  try{await sequelize.transaction(async transaction=>{
   const [s]=await read(`SELECT m.*,c.email,c.company_name FROM carrier_billing_mail m JOIN carriers c ON c.id=m.carrier_id WHERE m.carrier_id=:cid AND m.enabled AND m.next_at<=now() FOR UPDATE OF m SKIP LOCKED`,{cid:row.carrier_id},transaction);
   if(!s)return;
   if(!s.email||s.email.endsWith('.invalid'))throw Error('Email công ty chưa hợp lệ');
   const period=new Date(new Date(s.next_at).getTime()+7*3600000);
   const rep={cid:s.carrier_id,from:new Date(Date.UTC(period.getUTCFullYear(),period.getUTCMonth()-1,1,-7)),to:new Date(Date.UTC(period.getUTCFullYear(),period.getUTCMonth(),1,-7))};
   const fees=await read(`SELECT b.booking_code AS code,d.vehicle_plate AS plate,COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd) AS amount,
    CASE WHEN d.adjusted_fee_vnd=0 THEN 'Đã miễn' WHEN p.status='PAID' THEN 'Đã thanh toán' WHEN d.revision=0 THEN 'Chờ xác nhận' ELSE 'Chưa thanh toán' END AS status
    FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id
    WHERE b.carrier_id=:cid AND d.calculated_fee_vnd>0 AND ((d.exited_at>=:from AND d.exited_at<:to) OR (d.revision>0 AND COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)>0 AND p.status IS DISTINCT FROM 'PAID'))`,rep,transaction);
   const shifts=await read(`SELECT code,container_no AS plate,amount,CASE WHEN status='PAID' THEN 'Đã thanh toán' ELSE 'Chưa thanh toán' END AS status FROM yard_shifting_charges WHERE carrier_id=:cid AND ((created_at>=:from AND created_at<:to) OR status='UNPAID')`,rep,transaction);
   const payments=await read(`SELECT p.number AS code,p.amount,p.status FROM eport_service_payments p JOIN eport_service_drafts d ON d.id=p.draft_id WHERE d.carrier_id=:cid AND p.created_at>=:from AND p.created_at<:to`,rep,transaction);
   const outstanding=[...fees,...shifts].filter(x=>x.status==='Chưa thanh toán').reduce((a,x)=>a+Number(x.amount),0);
   const gatePending=payments.filter(x=>['PENDING','SUBMITTED'].includes(x.status)).reduce((a,x)=>a+Number(x.amount),0);
   const money=n=>Number(n).toLocaleString('vi-VN')+' đ';
   const text=`Báo cáo chi phí tháng — ${s.company_name}\n\nThanh toán lịch cổng / dịch vụ ePort:\n${payments.map(x=>`${x.code}: ${money(x.amount)} (${x.status})`).join('\n')||'Không có giao dịch mới.'}\n\nChi phí phát sinh:\n${[...fees,...shifts].map(x=>`${x.code} | ${x.plate||''} | ${money(x.amount)} | ${x.status}`).join('\n')||'Không phát sinh.'}\n\nChi phí phát sinh chưa thanh toán: ${money(outstanding)}.\nGiao dịch lịch cổng / dịch vụ đang chờ thanh toán hoặc xử lý: ${money(gatePending)}.\n${outstanding||gatePending?'Đề nghị quý công ty thanh toán các khoản chưa trả trong mục Chi phí & thanh toán của NexusPort.':'Không có chi phí phát sinh cần nhắc thanh toán.'}\nKhoản chờ xác nhận chưa tính vào yêu cầu thanh toán.`;
   await deliverMail({to:s.email,subject:'[NexusPort] Tổng hợp chi phí và nhắc thanh toán tháng',text});
   await sequelize.query('INSERT INTO carrier_billing_mail_log(carrier_id,period_at,recipient) VALUES(:cid,:period,:email) ON CONFLICT DO NOTHING',{replacements:{cid:s.carrier_id,period:s.next_at,email:s.email},transaction});
   await sequelize.query('UPDATE carrier_billing_mail SET last_sent_at=now(),next_at=:next,last_error=NULL WHERE carrier_id=:cid',{replacements:{cid:s.carrier_id,next:nextMonthly()},transaction});
  });}catch(e){console.warn('[BillingMail]',e.message);await sequelize.query('UPDATE carrier_billing_mail SET last_error=:error WHERE carrier_id=:cid',{replacements:{cid:row.carrier_id,error:e.message.slice(0,500)}});}
 }
 }finally{running=false;}
}
function start(){const timer=setInterval(()=>void run().catch(e=>console.warn('[BillingMail]',e.message)),60000);timer.unref();return()=>clearInterval(timer);}
module.exports={run,start};
