'use strict';
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { fail } = require('./dispatch.policy');

const pageSize = 10;

async function list({ view = 'active', page = '1' }) {
  const pageNumber = Number(page);
  if (!['active', 'fees'].includes(view) || !Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > 10000) {
    throw fail('Bộ lọc lưu trú không hợp lệ.', 422);
  }
  const active = view === 'active';
  const filter = active ? 'd.gate_out_id IS NULL' : 'd.calculated_fee_vnd > 0';
  const order = active ? 'd.deadline_at, d.gate_in_id' : '(d.revision > 0), d.exited_at DESC, d.gate_in_id';
  const rows = await sequelize.query(
    `SELECT d.gate_in_id AS id, d.booking_id AS "bookingId", b.booking_code AS "bookingCode",
            COALESCE(d.vehicle_plate, b.vehicle_plate) AS "vehiclePlate",
            d.entered_at AS "enteredAt", d.deadline_at AS "deadlineAt", d.exited_at AS "exitedAt",
            d.calculated_fee_vnd AS "calculatedFeeVnd", d.adjusted_fee_vnd AS "adjustedFeeVnd",
            d.rate_vnd AS "rateVnd", d.revision, r.reason AS "reviewReason"
     FROM vehicle_dwell_visits d
     JOIN bookings b ON b.id = d.booking_id
     LEFT JOIN vehicle_dwell_reviews r ON r.gate_in_id = d.gate_in_id AND r.revision = d.revision
     WHERE ${filter}
     ORDER BY ${order} LIMIT :limit OFFSET :offset`,
    { replacements: { limit: pageSize + 1, offset: (pageNumber - 1) * pageSize }, type: QueryTypes.SELECT }
  );
  return { visits: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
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
         AND :amountVnd <= calculated_fee_vnd
       RETURNING gate_in_id, revision
     )
     INSERT INTO vehicle_dwell_reviews (gate_in_id, revision, reviewed_by, reason, amount_vnd)
     SELECT gate_in_id, revision, :actorId, :note, :amountVnd FROM changed
     RETURNING revision`,
    { replacements: { gateInId, actorId, revision, amountVnd, note }, type: QueryTypes.SELECT }
  );
  if (!record) throw fail('Khoản phí đã thay đổi hoặc mức điều chỉnh vượt phí gốc.');
  return record;
}

module.exports = { list, review };
