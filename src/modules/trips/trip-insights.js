'use strict';
const {sequelize}=require('../../config/database');

const summarySql=`SELECT count(*)::int AS total,
 count(*) FILTER(WHERE status='Assigned')::int AS assigned,
 count(*) FILTER(WHERE status NOT IN ('Assigned','Completed','Gate Out Completed','Vehicle Returned','Cancelled'))::int AS "inProgress",
 count(*) FILTER(WHERE status NOT IN ('Completed','Gate Out Completed','Vehicle Returned','Cancelled'))::int AS unfinished,
 count(*) FILTER(WHERE status IN ('Completed','Gate Out Completed','Vehicle Returned'))::int AS completed,
 count(*) FILTER(WHERE status='Cancelled')::int AS cancelled
 FROM transport_trips WHERE driver_id=:driverId`;

async function getDriverTripSummary(driverId){
 const [summary]=await sequelize.query(summarySql,{replacements:{driverId},type:sequelize.QueryTypes.SELECT});
 return summary;
}

async function getTripCargo(bookingId){
 if(!bookingId)return [];
 const rows=await sequelize.query(`SELECT c.id,c.container_no AS "containerNo",ct.code AS "containerType",
 COALESCE(types.name_vi,d.cargo_type::text) AS "cargoType",d.gross_weight_kg AS "grossWeightKg",
 d.load_status::text AS "loadStatus",d.seal_number AS "sealNumber",
 CASE WHEN v.visit_status='active' AND p.id IS NOT NULL THEN concat_ws('.',bl.code,lpad(s.bay::text,2,'0'),lpad(s.row_no::text,2,'0'),s.tier) END AS "currentYardLocation"
 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id JOIN containers c ON c.id=bc.container_id
 LEFT JOIN container_types ct ON ct.id=c.container_type_id
 LEFT JOIN container_declarations d ON d.id=bc.declaration_id AND d.container_id=c.id AND d.carrier_id=b.carrier_id
 LEFT JOIN container_cargo_types types ON types.code::text=d.cargo_type::text
 LEFT JOIN container_visits v ON v.id=bc.container_visit_id AND v.container_id=c.id
 LEFT JOIN container_positions p ON p.container_id=c.id AND p.is_current AND v.visit_status='active' AND p.placed_at>=v.started_at
 LEFT JOIN yard_slots s ON s.id=p.slot_id LEFT JOIN yard_blocks bl ON bl.id=s.block_id
 WHERE bc.booking_id=:bookingId ORDER BY c.container_no,c.id`,{replacements:{bookingId},type:sequelize.QueryTypes.SELECT});
 return rows.map(r=>({...r,grossWeightKg:r.grossWeightKg==null?null:Number(r.grossWeightKg)}));
}

const INCIDENT_TYPES={VEHICLE:'Sự cố phương tiện',TRAFFIC:'Nguy cơ trễ hẹn',CONTAINER:'Hư hỏng container / seal',YARD:'Sự cố giao nhận tại bãi',OTHER:'Sự cố vận chuyển'};
async function reportDriverTripIncident(user,tripId,input){
 const type=INCIDENT_TYPES[input.category];const description=String(input.description||'').trim();
 if(!type||!['NORMAL','HIGH'].includes(input.urgency)||description.length<5||description.length>2000)throw Object.assign(new Error('Kiểm tra loại, mức độ và mô tả sự cố (5–2.000 ký tự).'),{statusCode:422});
 const trip=await require('./trips.service').getTripById(tripId,user.id);
 return require('../yard/yard-incidents').createReport({id:user.id,role:user.role,username:user.username,full_name:user.fullName},{
  type,severity:input.urgency==='HIGH'?'HIGH':'MEDIUM',description,
  location:trip.containers?.find(c=>c.currentYardLocation)?.currentYardLocation||`Chuyến ${trip.tripCode}`,
  containerNo:trip.containerNo||null,equipment:trip.truckPlate||null,
  details:{kind:'driver_trip',tripId:trip.id,bookingId:trip.bookingId||null}
 }, {assessDamage:false});
}
module.exports={getDriverTripSummary,getTripCargo,reportDriverTripIncident,summarySql};
