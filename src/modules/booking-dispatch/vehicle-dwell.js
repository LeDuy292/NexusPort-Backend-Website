'use strict';
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { fail } = require('./dispatch.policy');

const pageSize = 10;
const paymentStatusSql = `CASE WHEN d.adjusted_fee_vnd=0 THEN 'WAIVED'
  WHEN p.status='PAID' THEN 'PAID' WHEN d.revision=0 THEN 'REVIEW' ELSE 'UNPAID' END`;

async function list({ view = 'active', page = '1', carrierId = '', paymentStatus = '', sort = view === 'active' ? 'deadline' : 'newest' }) {
  const pageNumber = Number(page);
  if (!['active', 'fees'].includes(view) || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 10000
      || typeof carrierId !== 'string' || (carrierId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(carrierId))
      || !['deadline','newest','company','price_desc','price_asc'].includes(sort)
      || !['','PAID','UNPAID','REVIEW','WAIVED'].includes(paymentStatus) || (view === 'active' && paymentStatus)) {
    throw fail('Bộ lọc lưu trú không hợp lệ.', 422);
  }
  const active = view === 'active';
  const filter = active ? 'd.gate_out_id IS NULL' : 'd.calculated_fee_vnd > 0';
  const price = active ? 'vehicle_dwell_fee(extract(epoch FROM now()-d.deadline_at), d.rate_vnd)' : 'COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)';
  const date = active ? 'd.entered_at' : 'd.exited_at';
  const order = {
    deadline: 'd.deadline_at ASC', newest: `${date} DESC`,
    company: `lower(c.company_name) ASC, ${date} DESC`,
    price_desc: `${price} DESC, ${date} DESC`, price_asc: `${price} ASC, ${date} DESC`,
  }[sort] + ', d.gate_in_id';
  const companies = await sequelize.query(
    `SELECT DISTINCT c.id, c.company_name AS name FROM vehicle_dwell_visits d
     JOIN bookings b ON b.id=d.booking_id JOIN carriers c ON c.id=b.carrier_id
     WHERE ${filter} ORDER BY name,c.id`, { type: QueryTypes.SELECT }
  );
  const rows = await sequelize.query(
    `SELECT d.gate_in_id AS id, d.booking_id AS "bookingId", b.booking_code AS "bookingCode",
            COALESCE(d.vehicle_plate, b.vehicle_plate) AS "vehiclePlate",
            c.id AS "carrierId", c.company_name AS "companyName",
            d.entered_at AS "enteredAt", d.deadline_at AS "deadlineAt", d.exited_at AS "exitedAt",
            d.calculated_fee_vnd AS "calculatedFeeVnd", d.adjusted_fee_vnd AS "adjustedFeeVnd",
            d.rate_vnd AS "rateVnd", d.revision, r.reason AS "reviewReason",
            ${paymentStatusSql} AS "paymentStatus", p.paid_at AS "paidAt"
     FROM vehicle_dwell_visits d
     JOIN bookings b ON b.id = d.booking_id
     JOIN carriers c ON c.id = b.carrier_id
     LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id
     LEFT JOIN vehicle_dwell_reviews r ON r.gate_in_id = d.gate_in_id AND r.revision = d.revision
     WHERE ${filter}${carrierId ? ' AND b.carrier_id=:carrierId' : ''}${paymentStatus ? ` AND (${paymentStatusSql})=:paymentStatus` : ''}
     ORDER BY ${order} LIMIT :limit OFFSET :offset`,
    { replacements: { carrierId, paymentStatus, limit: pageSize + 1, offset: (pageNumber - 1) * pageSize }, type: QueryTypes.SELECT }
  );
  return { visits: rows.slice(0, pageSize), hasNext: rows.length > pageSize, companies };
}

async function review(gateInId, actorId, { revision, amountVnd, reason } = {}) {
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(gateInId)
      || !Number.isInteger(revision) || revision < 0 || revision >= 2147483647
      || !Number.isInteger(amountVnd) || amountVnd < 0 || amountVnd > 2147483647
      || !note || note.length > 500) {
    throw fail('Cần nhập mức phí và lý do điều chỉnh hợp lệ.', 422);
  }
  // The revision check and audit insert commit together, including concurrent reviews.
  const [record] = await sequelize.query(
    `WITH changed AS (
       UPDATE vehicle_dwell_visits
       SET adjusted_fee_vnd = :amountVnd, revision = revision + 1
       WHERE gate_in_id = :gateInId AND revision = :revision AND calculated_fee_vnd > 0
         AND :amountVnd IN (0, calculated_fee_vnd) AND revision=0
         AND NOT EXISTS(SELECT 1 FROM carrier_dwell_payments p WHERE p.gate_in_id=vehicle_dwell_visits.gate_in_id)
       RETURNING gate_in_id, revision
     )
     INSERT INTO vehicle_dwell_reviews (gate_in_id, revision, reviewed_by, reason, amount_vnd)
     SELECT gate_in_id, revision, :actorId, :note, :amountVnd FROM changed
     RETURNING revision`,
    { replacements: { gateInId, actorId, revision, amountVnd, note }, type: QueryTypes.SELECT }
  );
  if (!record) throw fail('Chỉ được xác nhận theo biểu phí hoặc miễn toàn bộ do lỗi cảng; khoản phí đã xử lý không được sửa.');
  try {
    const { getIO } = require('../../config/socket');
    const io = getIO();
    if (io) {
      const notifications = await sequelize.query("SELECT recipient_user_id FROM cargo_notifications WHERE document_type='vehicle_dwell' AND document_id=:id", {replacements:{id:gateInId},type:QueryTypes.SELECT});
      for (const row of notifications) io.to(`user:${row.recipient_user_id}`).emit('cargo_notification:new', {eventType:'VehicleDwellPaymentDue'});
    }
  } catch (error) { console.warn('[VehicleDwell] Notification refresh failed:',error.message); }
  return record;
}

module.exports = { list, review };
