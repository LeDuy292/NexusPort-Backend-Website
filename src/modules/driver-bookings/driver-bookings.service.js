'use strict';

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { decorate } = require('../booking-dispatch/dispatch.policy');

const read = (sql, replacements = {}, transaction) => sequelize.query(sql, {
  replacements, type: QueryTypes.SELECT, transaction,
});

function fail(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

async function getProfile(userId) {
  const rows = await read(`SELECT d.id, d.full_name AS "fullName", d.license_number AS "licenseNumber",
    c.company_name AS "carrierName" FROM drivers d JOIN carriers c ON c.id=d.carrier_id
    WHERE d.user_id=:userId`, { userId });
  return rows[0] || null;
}

// Cargo comes from the exact booking declaration, never from legacy shared master data.
const BOOKING_FIELDS = `SELECT b.id, b.booking_code AS "bookingCode", b.booking_type AS "bookingType",
  b.status::text AS status,
  (SELECT max(a.created_at) FROM audit_logs a WHERE a.target_id=b.id AND a.action='MANUAL_COMPLETE_FLOW') AS "administrativelyCompletedAt", b.driver_id AS "driverId", d.full_name AS "driverName",
  cr.company_name AS "carrierName", COALESCE(t.plate_number,b.vehicle_plate) AS "truckPlate",
  b.appointment_start AS "appointmentStart", b.appointment_end AS "appointmentEnd",
  b.approved_at AS "approvedAt", b.rejected_reason AS "rejectedReason", b.description,
  b.created_at AS "createdAt", b.gate_type AS "gateType",
  CASE WHEN b.status::text IN ('approved','ready') THEN pickup_yard_block_reason(b.id) END AS "pickupBlockReason",
  EXISTS(SELECT 1 FROM bookings other WHERE other.id<>b.id
    AND (other.driver_id=b.driver_id OR (b.truck_id IS NOT NULL AND other.truck_id=b.truck_id))
    AND ((other.status::text IN ('approved','ready') AND EXISTS(SELECT 1 FROM booking_dispatch_state s
      WHERE s.booking_id=other.id AND s.status IN ('called','acknowledged')))
      OR EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=other.id AND g.gate_type='gate_in' AND g.status='completed'
        AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.target_id=other.id AND a.action='MANUAL_COMPLETE_FLOW')
        AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=other.id AND x.gate_type='gate_out'
          AND x.status='completed' AND x.checked_at>=g.checked_at)))) AS "fleetBusy",
  (SELECT reason FROM booking_admission_blocks blocked WHERE blocked.booking_id=b.id
    AND blocked.dispatch_version=ds.version AND blocked.checked_at>now()-interval '15 seconds') AS "admissionBlockReason",
  (SELECT jsonb_build_object('id',e.id,'status',CASE WHEN e.status IN ('pending_ack','active') AND e.valid_until<=now() THEN 'expired' ELSE e.status END,
    'validFrom',e.valid_from,'validUntil',e.valid_until,'vehiclePlate',e.vehicle_plate,
    'issuedAt',e.issued_at,'revokedAt',CASE WHEN e.status='revoked' THEN (
      SELECT o.created_at FROM booking_dispatch_outbox o WHERE o.booking_id=b.id
        AND o.version>e.dispatch_version AND o.kind IN ('released','delayed','withdrawn')
      ORDER BY o.version LIMIT 1
    ) END)
    FROM gate_entry_orders e WHERE e.booking_id=b.id ORDER BY e.issued_at DESC,e.dispatch_version DESC LIMIT 1) AS "gateEntryOrder",
  CASE WHEN ds.booking_id IS NULL THEN NULL ELSE jsonb_build_object(
    'status',ds.status,'action',ds.action,'arrivedAt',ds.arrived_at,'readyAt',ds.ready_at,
    'calledAt',ds.called_at,'callExpiresAt',ds.call_expires_at,'acknowledgedAt',ds.acknowledged_at,
    'holdUntil',ds.hold_until,'message',ds.message,'version',ds.version,'updatedAt',ds.updated_at) END AS dispatch,
  COALESCE((SELECT jsonb_agg(jsonb_build_object(
    'id',c.id,'containerNo',c.container_no,'containerType',ct.code,
    'cargoType',COALESCE(cargo.name_vi,decl.cargo_type::text),
    'grossWeightKg',decl.gross_weight_kg,'loadStatus',decl.load_status,
    'sealNumber',decl.seal_number,'customerName',decl.customer_name))
    FROM booking_containers bc JOIN containers c ON c.id=bc.container_id
    LEFT JOIN container_types ct ON ct.id=c.container_type_id
    LEFT JOIN container_declarations decl ON decl.id=bc.declaration_id AND decl.carrier_id=b.carrier_id
    LEFT JOIN container_cargo_types cargo ON cargo.code::text=decl.cargo_type::text
    WHERE bc.booking_id=b.id),'[]'::jsonb) AS containers
  FROM bookings b JOIN drivers d ON d.id=b.driver_id
  JOIN carriers cr ON cr.id=b.carrier_id LEFT JOIN trucks t ON t.id=b.truck_id
  LEFT JOIN booking_dispatch_state ds ON ds.booking_id=b.id`;
const BOOKING_SELECT = BOOKING_FIELDS + ' WHERE d.user_id=:userId';

async function getFeed(userId) {
  await require('../booking-dispatch/dispatch.service').syncManifestGateBookings().catch(() => {});
  // Đồng bộ lịch hẹn đã duyệt với danh sách chuyến vận chuyển của tài xế.
  await require('../trips/trips.service').ensureTripsForDriverBookings(userId).catch(() => {});
  const [profile, bookings, notifications, counts] = await Promise.all([
    getProfile(userId),
    read(`${BOOKING_SELECT} ORDER BY b.created_at DESC LIMIT 100`, { userId }),
    read(`SELECT n.id,n.booking_id AS "bookingId",b.booking_code AS "bookingCode",n.event_key AS kind,
      n.title,n.message,n.is_read AS "isRead",n.created_at AS "createdAt"
      FROM driver_booking_notifications n JOIN bookings b ON b.id=n.booking_id
      JOIN drivers d ON d.id=b.driver_id AND d.user_id=n.user_id
      WHERE n.user_id=:userId ORDER BY n.created_at DESC LIMIT 50`, { userId }),
    read(`SELECT count(*)::int AS count FROM driver_booking_notifications n
      JOIN bookings b ON b.id=n.booking_id JOIN drivers d ON d.id=b.driver_id AND d.user_id=n.user_id
      WHERE n.user_id=:userId AND NOT n.is_read`, { userId }),
  ]);
  const yard = await require('../booking-dispatch/yard-admission').snapshot();
  return { profile, bookings: bookings.map(b => decorate(b, new Date(), yard)), notifications, unreadCount: counts[0].count, serverTime: new Date().toISOString() };
}

async function getBooking(userId, id) {
  const rows = await read(`${BOOKING_SELECT} AND b.id=:id`, { userId, id });
  if (!rows[0]) throw fail(404, 'Không tìm thấy booking được giao cho tài xế này.');
  return decorate(rows[0], new Date(), await require('../booking-dispatch/yard-admission').snapshot());
}

async function markRead(userId, id) {
  const rows = await read(`UPDATE driver_booking_notifications n SET is_read=true
    WHERE n.user_id=:userId AND n.id=:id AND EXISTS (
      SELECT 1 FROM bookings b JOIN drivers d ON d.id=b.driver_id
      WHERE b.id=n.booking_id AND d.user_id=:userId) RETURNING n.id`, { userId, id });
  if (!rows.length) throw fail(404, 'Không tìm thấy thông báo.');
}

module.exports = { BOOKING_FIELDS, getFeed, getBooking, markRead };
