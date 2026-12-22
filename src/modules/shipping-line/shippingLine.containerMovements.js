'use strict';

/**
 * Cont theo chuyến tàu của hãng tàu đang đăng nhập (chỉ đọc).
 *  - Chiều xuất: mỗi chuyến tàu (export_voyages) kèm các cont đã khai trong booking, cho biết cont nào đã lên tàu,
 *    cont nào chưa (đang trong bãi chờ xếp / đã vào cổng / chưa vào cảng) và cont bị loại.
 *  - Chiều nhập: mỗi chuyến tàu của hồ sơ hàng nhập (import_shipments) kèm các cont, cho biết cont nào đã dỡ hạ bãi.
 *    Cont đã dỡ hạ bãi nhận theo tiền tố của hãng nhưng chưa gắn hồ sơ nhập nằm trong nhóm "chưa gắn chuyến tàu".
 * Phạm vi theo id hãng tàu (shipping_line_id) của tài khoản; Administrator xem tất cả.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');

const run = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const MY_LINE = `(SELECT shipping_line_id FROM shipping_line_accounts WHERE user_id = :me LIMIT 1)`;
const PEERS = `(SELECT user_id FROM shipping_line_accounts WHERE shipping_line_id = ${MY_LINE} UNION SELECT CAST(:me AS uuid))`;

const POSITION_OF = (containerIdExpr) => `(
  SELECT yb.code || '.' || lpad(ys.bay::text, 2, '0') || '.' || lpad(ys.row_no::text, 2, '0') || '.' || ys.tier
    FROM container_positions p JOIN yard_slots ys ON ys.id = p.slot_id JOIN yard_blocks yb ON yb.id = ys.block_id
   WHERE p.container_id = ${containerIdExpr} AND p.is_current LIMIT 1)`;

const num = (v) => (v == null ? null : Number(v));

async function getContainerMovements(actor) {
  const r = { me: actor.id, all: actor.role === 'Administrator' };

  const [lineRow, exportVoyages, exportContainers, importContainers, orphanDischarged] = await Promise.all([
    run(`SELECT l.short_name AS "shortName", l.full_name AS "fullName"
           FROM shipping_line_accounts a JOIN shipping_lines l ON l.id = a.shipping_line_id
          WHERE a.user_id = :me LIMIT 1`, r),

    run(`SELECT ev.id, ev.vessel_name AS "vesselName", ev.voyage_number AS "voyageNumber",
                ev.port_of_loading AS pol, ev.port_of_discharge AS pod, ev.etd, ev.eta,
                ev.cy_cutoff AS "cyCutoff", ev.status, ev.departed_at AS "departedAt"
           FROM export_voyages ev
          WHERE (:all OR ev.shipping_line_id = ${MY_LINE} OR ev.line_user_id IN ${PEERS})
          ORDER BY COALESCE(ev.etd, ev.created_at) DESC`, r),

    run(`SELECT eb.voyage_id AS "voyageId", ebc.container_no AS "containerNo", ebc.type_code AS "containerType",
                eb.booking_no AS "bookingNo", eb.bl_number AS "blNumber", ebc.seal_number AS "sealNo",
                ebc.vgm_kg AS "vgmKg", ebc.loaded_at AS "loadedAt", ebc.gate_in_at AS "gateInAt",
                ebc.exclusion_reason AS "exclusionReason",
                CASE
                  WHEN ebc.loaded_at IS NOT NULL OR ebc.status IN ('Loaded', 'LOADED') THEN 'LOADED'
                  WHEN ebc.status IN ('Excluded', 'EXCLUDED') OR ebc.active = false OR eb.status IN ('Cancelled', 'CANCELLED') THEN 'EXCLUDED'
                  WHEN pos.code IS NOT NULL THEN 'IN_YARD'
                  WHEN ebc.gate_in_at IS NOT NULL THEN 'GATED_IN'
                  ELSE 'NOT_ARRIVED'
                END AS state,
                pos.code AS "yardPosition"
           FROM export_bookings eb
           JOIN export_voyages ev ON ev.id = eb.voyage_id
           JOIN export_booking_containers ebc ON ebc.export_booking_id = eb.id
           LEFT JOIN LATERAL (SELECT cc.id FROM containers cc
                       WHERE cc.id = ebc.container_id OR (ebc.container_id IS NULL AND upper(cc.container_no) = upper(ebc.container_no))
                       LIMIT 1) c ON true
           LEFT JOIN LATERAL (SELECT ${POSITION_OF('c.id')} AS code) pos ON true
          WHERE (:all OR ev.shipping_line_id = ${MY_LINE} OR ev.line_user_id IN ${PEERS})
          ORDER BY ebc.container_no`, r),

    run(`SELECT COALESCE(s.vessel_name, '') AS "vesselName", COALESCE(s.voyage_number, '') AS "voyageNumber",
                s.eta, s.port_of_loading AS pol, s.bl_number AS "blNumber",
                isc.container_no AS "containerNo", isc.iso_type AS "containerType", isc.seal_no AS "sealNo",
                isc.gross_weight_kg AS "grossWeightKg",
                v.started_at AS "dischargedAt", v.completed_at AS "leftYardAt",
                CASE WHEN v.id IS NULL THEN 'NOT_DISCHARGED' WHEN v.visit_status = 'active' THEN 'IN_YARD' ELSE 'LEFT_YARD' END AS state,
                CASE WHEN v.visit_status = 'active' THEN ${POSITION_OF('c.id')} END AS "yardPosition"
           FROM import_shipments s
           JOIN import_shipment_containers isc ON isc.shipment_id = s.id
           LEFT JOIN LATERAL (SELECT cc.id FROM containers cc WHERE upper(cc.container_no) = upper(isc.container_no) LIMIT 1) c ON true
           LEFT JOIN LATERAL (
             SELECT cv.id, cv.started_at, cv.completed_at, cv.visit_status
               FROM container_visits cv
              -- Hạ cont thủ công (manual-putdown) tạo lượt lưu bãi không ghi movement_type: vẫn là cont đã dỡ hạ bãi
              WHERE cv.container_id = c.id AND (cv.movement_type = 'vessel_discharge' OR cv.movement_type IS NULL)
                AND cv.started_at IS NOT NULL AND cv.visit_status <> 'canceled'
              ORDER BY cv.started_at DESC LIMIT 1) v ON true
          WHERE (:all OR s.shipping_line_id = ${MY_LINE} OR s.line_user_id IN ${PEERS})
          ORDER BY s.eta DESC NULLS LAST, isc.container_no`, r),

    // Cont đã dỡ hạ bãi theo tiền tố của hãng nhưng không nằm trong hồ sơ hàng nhập nào
    run(`SELECT c.container_no AS "containerNo", COALESCE(ct.code, c.iso_size_type) AS "containerType",
                v.bl_booking_no AS "blNumber", v.gross_weight_kg AS "grossWeightKg",
                v.started_at AS "dischargedAt", v.completed_at AS "leftYardAt",
                CASE WHEN v.visit_status = 'active' THEN 'IN_YARD' ELSE 'LEFT_YARD' END AS state,
                CASE WHEN v.visit_status = 'active' THEN ${POSITION_OF('c.id')} END AS "yardPosition"
           FROM container_visits v
           JOIN containers c ON c.id = v.container_id
           LEFT JOIN container_types ct ON ct.id = c.container_type_id
          WHERE v.movement_type = 'vessel_discharge' AND v.started_at IS NOT NULL AND v.visit_status <> 'canceled'
            AND NOT EXISTS (SELECT 1 FROM import_shipment_containers isc WHERE upper(isc.container_no) = upper(c.container_no))
            AND (:all OR EXISTS (SELECT 1 FROM shipping_line_prefixes px
                                  WHERE px.prefix = upper(left(c.container_no, 4)) AND px.shipping_line_id = ${MY_LINE}))
          ORDER BY v.started_at DESC
          LIMIT 500`, r),
  ]);

  const byVoyage = new Map(exportVoyages.map((v) => [v.id, { ...v, containers: [] }]));
  for (const c of exportContainers) {
    const voyage = byVoyage.get(c.voyageId);
    if (voyage) voyage.containers.push({ ...c, voyageId: undefined, vgmKg: num(c.vgmKg) });
  }
  const exportList = [...byVoyage.values()].map((v) => {
    const active = v.containers.filter((c) => c.state !== 'EXCLUDED');
    const loaded = active.filter((c) => c.state === 'LOADED').length;
    return { ...v, total: active.length, loaded, pending: active.length - loaded, excluded: v.containers.length - active.length };
  });

  const importGroups = new Map();
  for (const c of importContainers) {
    const key = `${c.vesselName}|${c.voyageNumber}`;
    if (!importGroups.has(key)) {
      importGroups.set(key, { id: key, vesselName: c.vesselName || null, voyageNumber: c.voyageNumber || null, eta: c.eta, pol: c.pol, containers: [] });
    }
    const group = importGroups.get(key);
    if (!group.containers.some((x) => x.containerNo === c.containerNo)) {
      group.containers.push({
        containerNo: c.containerNo, containerType: c.containerType, blNumber: c.blNumber, sealNo: c.sealNo,
        grossWeightKg: num(c.grossWeightKg), state: c.state, dischargedAt: c.dischargedAt, leftYardAt: c.leftYardAt, yardPosition: c.yardPosition,
      });
    }
  }
  if (orphanDischarged.length) {
    importGroups.set('unlinked', {
      id: 'unlinked', vesselName: null, voyageNumber: null, eta: null, pol: null, unlinked: true,
      containers: orphanDischarged.map((c) => ({ ...c, grossWeightKg: num(c.grossWeightKg) })),
    });
  }
  const importList = [...importGroups.values()].map((g) => {
    const discharged = g.containers.filter((c) => c.state !== 'NOT_DISCHARGED').length;
    return { ...g, total: g.containers.length, discharged, pending: g.containers.length - discharged };
  });

  return { shippingLine: lineRow[0] || null, exportVoyages: exportList, importVoyages: importList };
}

module.exports = { getContainerMovements };
