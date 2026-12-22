'use strict';

/**
 * Cont của hãng tàu đang đăng nhập (chỉ đọc):
 *  - Chiều xuất: container đã xếp lên tàu (export_booking_containers.loaded_at).
 *  - Chiều nhập: container đã dỡ từ tàu và hạ vào bãi (container_visits movement_type = vessel_discharge).
 * Cont nhập thuộc hãng nếu nằm trong lô hàng nhập (import_shipments) của hãng, hoặc tiền tố số container
 * (4 ký tự đầu) thuộc hãng trong shipping_line_prefixes. Administrator xem tất cả.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');

const run = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const MY_LINE = `(SELECT shipping_line_id FROM shipping_line_accounts WHERE user_id = :me LIMIT 1)`;
const PEERS = `(SELECT user_id FROM shipping_line_accounts WHERE shipping_line_id = ${MY_LINE} UNION SELECT CAST(:me AS uuid))`;

async function getContainerMovements(actor, { search = '', limit = 500 } = {}) {
  const r = {
    me: actor.id,
    all: actor.role === 'Administrator',
    q: `%${String(search || '').trim().toUpperCase()}%`,
    limit: Math.min(Math.max(Number(limit) || 500, 1), 1000),
  };

  const [lineRow, loaded, discharged] = await Promise.all([
    run(`SELECT l.short_name AS "shortName", l.full_name AS "fullName"
           FROM shipping_line_accounts a JOIN shipping_lines l ON l.id = a.shipping_line_id
          WHERE a.user_id = :me LIMIT 1`, r),

    run(`SELECT ebc.container_no AS "containerNo", ebc.type_code AS "containerType", ebc.seal_number AS "sealNo",
                ebc.vgm_kg AS "vgmKg", ebc.cargo_type AS "cargoType", ebc.loaded_at AS "loadedAt",
                eb.booking_no AS "bookingNo", eb.bl_number AS "blNumber", eb.port_of_discharge AS pod,
                ev.vessel_name AS "vesselName", ev.voyage_number AS "voyageNumber", ev.etd
           FROM export_booking_containers ebc
           JOIN export_bookings eb ON eb.id = ebc.export_booking_id
           LEFT JOIN export_voyages ev ON ev.id = eb.voyage_id
          WHERE (ebc.loaded_at IS NOT NULL OR ebc.status IN ('Loaded', 'LOADED'))
            AND (:all OR eb.shipping_line_id = ${MY_LINE} OR eb.line_user_id IN ${PEERS})
            AND (:q = '%%' OR upper(ebc.container_no) LIKE :q OR upper(COALESCE(eb.booking_no, '')) LIKE :q
                 OR upper(COALESCE(ev.vessel_name, '')) LIKE :q OR upper(COALESCE(ev.voyage_number, '')) LIKE :q)
          ORDER BY ebc.loaded_at DESC NULLS LAST, ebc.container_no
          LIMIT :limit`, r),

    run(`SELECT c.container_no AS "containerNo", COALESCE(ct.code, c.iso_size_type) AS "containerType",
                v.started_at AS "dischargedAt", v.completed_at AS "leftYardAt",
                CASE WHEN v.visit_status = 'active' THEN 'IN_YARD' ELSE 'LEFT_YARD' END AS "yardStatus",
                COALESCE(s.bl_number, v.bl_booking_no) AS "blNumber", s.vessel_name AS "vesselName",
                s.voyage_number AS "voyageNumber", COALESCE(s.consignee, v.customer_name) AS consignee,
                v.cargo_type::text AS "cargoType", v.gross_weight_kg AS "grossWeightKg",
                (SELECT yb.code || '.' || lpad(ys.bay::text, 2, '0') || '.' || lpad(ys.row_no::text, 2, '0') || '.' || ys.tier
                   FROM container_positions p JOIN yard_slots ys ON ys.id = p.slot_id JOIN yard_blocks yb ON yb.id = ys.block_id
                  WHERE p.container_id = c.id AND p.is_current LIMIT 1) AS "yardPosition"
           FROM container_visits v
           JOIN containers c ON c.id = v.container_id
           LEFT JOIN container_types ct ON ct.id = c.container_type_id
           LEFT JOIN LATERAL (
             SELECT sh.bl_number, sh.vessel_name, sh.voyage_number, sh.consignee, sh.shipping_line_id, sh.line_user_id
               FROM import_shipment_containers isc JOIN import_shipments sh ON sh.id = isc.shipment_id
              WHERE upper(isc.container_no) = upper(c.container_no)
              ORDER BY sh.created_at DESC LIMIT 1) s ON true
          WHERE v.movement_type = 'vessel_discharge' AND v.started_at IS NOT NULL AND v.visit_status <> 'canceled'
            AND (:all
                 OR s.shipping_line_id = ${MY_LINE} OR s.line_user_id IN ${PEERS}
                 OR EXISTS (SELECT 1 FROM shipping_line_prefixes px
                             WHERE px.prefix = upper(left(c.container_no, 4)) AND px.shipping_line_id = ${MY_LINE}))
            AND (:q = '%%' OR upper(c.container_no) LIKE :q OR upper(COALESCE(s.bl_number, v.bl_booking_no, '')) LIKE :q
                 OR upper(COALESCE(s.vessel_name, '')) LIKE :q OR upper(COALESCE(s.voyage_number, '')) LIKE :q)
          ORDER BY v.started_at DESC, c.container_no
          LIMIT :limit`, r),
  ]);

  return {
    shippingLine: lineRow[0] || null,
    exportLoaded: loaded.map((x) => ({ ...x, vgmKg: x.vgmKg == null ? null : Number(x.vgmKg) })),
    importDischarged: discharged.map((x) => ({ ...x, grossWeightKg: x.grossWeightKg == null ? null : Number(x.grossWeightKg) })),
  };
}

module.exports = { getContainerMovements };
