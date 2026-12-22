'use strict';

/**
 * Xe đang ở trong cảng (đã vào cổng, chưa ra cổng) và vị trí ô bãi xe đang làm việc:
 *  - Chiều nhập (pickup, xe lấy cont): ô hiện tại của container.
 *  - Chiều xuất (dropoff, xe hạ cont): ô đã giữ chỗ cho container.
 * Nguồn "xe trong cảng" là vehicle_dwell_visits chưa có exited_at. Dữ liệu nhỏ, dùng để vẽ chấm xe trên sơ đồ bãi.
 * stage = 'DONE' khi xe đã làm xong ở bãi và đang chờ ra cổng: xe lấy cont đã được nâng cont lên xe
 * (yêu cầu giao cont hoàn tất, cont không còn ở ô nào) hoặc xe hạ cont đã hạ xong cont vào ô sau giờ xe vào cổng.
 * Khi đó không trả vị trí ô vì xe không còn đứng ở ô đó.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');

const SLOT_CODE = `regexp_replace(yb.code, '^Block\\s*', '', 'i')`;

async function getTrucksInYard() {
  const rows = await sequelize.query(`
    SELECT DISTINCT ON (v.vehicle_plate, c.id)
           v.vehicle_plate AS "vehiclePlate", v.entered_at AS "enteredAt",
           b.booking_code AS "bookingCode", lower(b.booking_type::text) AS "bookingType",
           b.driver_name AS "driverName", c.container_no AS "containerNo",
           pos.block, pos.bay, pos.row, pos.tier,
           CASE
             WHEN lower(b.booking_type::text) = 'dropoff'
                  AND EXISTS (SELECT 1 FROM container_positions cp
                               WHERE cp.container_id = c.id AND cp.is_current AND cp.placed_at >= v.entered_at) THEN 'DONE'
             WHEN lower(b.booking_type::text) <> 'dropoff' AND c.id IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM container_positions cp WHERE cp.container_id = c.id AND cp.is_current)
                  AND EXISTS (SELECT 1 FROM yard_gate_out_requests g
                               WHERE g.booking_code = b.booking_code
                                 AND (g.status = 'COMPLETED' OR g.flow_step >= 5)) THEN 'DONE'
             ELSE 'WORKING'
           END AS stage
      FROM vehicle_dwell_visits v
      JOIN bookings b ON b.id = v.booking_id
      LEFT JOIN booking_containers bc ON bc.booking_id = b.id
      LEFT JOIN containers c ON c.id = bc.container_id
      LEFT JOIN LATERAL (
        SELECT * FROM (
          SELECT 1 AS prio, ${SLOT_CODE} AS block, ys.bay, ys.row_no AS row, ys.tier
            FROM container_positions p
            JOIN yard_slots ys ON ys.id = p.slot_id JOIN yard_blocks yb ON yb.id = ys.block_id
           WHERE p.container_id = c.id AND p.is_current
          UNION ALL
          SELECT 2, ${SLOT_CODE}, ys.bay, ys.row_no, ys.tier
            FROM yard_slot_reservations r
            JOIN yard_slots ys ON ys.id = r.slot_id JOIN yard_blocks yb ON yb.id = ys.block_id
           WHERE r.container_id = c.id AND r.reserved_to IS NULL
          UNION ALL
          SELECT 3, regexp_replace(pyr.block_code, '^Block\\s*', '', 'i'), pyr.bay, pyr.row_no, COALESCE(pyr.tier, 1)
            FROM persistent_yard_reservations pyr
           WHERE c.container_no IS NOT NULL AND upper(pyr.container_no) = upper(c.container_no)
        ) x
        ORDER BY prio LIMIT 1
      ) pos ON true
     WHERE v.exited_at IS NULL
     ORDER BY v.vehicle_plate, c.id, v.entered_at DESC`, { type: QueryTypes.SELECT });

  return rows.map((r) => {
    const atSlot = r.stage !== 'DONE' && r.block;
    return {
      ...r,
      block: atSlot ? String(r.block).toUpperCase() : null,
      bay: atSlot && r.bay != null ? Number(r.bay) : null,
      row: atSlot && r.row != null ? Number(r.row) : null,
      tier: atSlot && r.tier != null ? Number(r.tier) : null,
    };
  });
}

module.exports = { getTrucksInYard };
