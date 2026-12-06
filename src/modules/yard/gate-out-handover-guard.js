'use strict';

const { sequelize } = require('../../config/database');

/**
 * Chuẩn bị xuất cổng chỉ được làm sau khi tài xế đã đến điểm giao nhận container
 * (bản ghi driver_route_progress.arrived_at của lượt Gate In gần nhất).
 * Tài xế không phải xác nhận tình trạng container nữa; bản ghi xác nhận cũ
 * (container_confirmation_audits) vẫn được chấp nhận để các lượt đã làm trước đó không bị chặn.
 * Container không gắn với lệnh xe nào (lệnh bãi tạo tay) không có tài xế để chờ xác nhận nên được bỏ qua.
 */
async function assertDriverHandedOver(containerNo) {
  const contNo = String(containerNo || '').trim().toUpperCase();
  if (!contNo) return;
  const [row] = await sequelize.query(`
    SELECT g.booking_id AS "bookingId", g.checked_at AS "gateInAt",
           (EXISTS(SELECT 1 FROM driver_route_progress p
                     JOIN containers c ON c.id = p.container_id
                    WHERE p.gate_transaction_id = g.id AND upper(trim(c.container_no)) = :contNo
                      AND p.arrived_at IS NOT NULL)
            OR EXISTS(SELECT 1 FROM container_confirmation_audits a
                        JOIN containers c ON c.id = a.container_id
                       WHERE a.booking_id = g.booking_id AND upper(trim(c.container_no)) = :contNo
                         AND a.confirmed_at >= g.checked_at)) AS "confirmed"
      FROM gate_transactions g
     WHERE upper(trim(g.container_number)) = :contNo AND g.gate_type = 'gate_in' AND g.status = 'completed'
       AND g.booking_id IS NOT NULL
     ORDER BY g.checked_at DESC LIMIT 1`,
  { replacements: { contNo }, type: sequelize.QueryTypes.SELECT });
  if (row && !row.confirmed) {
    const err = new Error(`Tài xế chưa xác nhận đã đến điểm giao nhận container ${contNo}. Chỉ chuẩn bị xuất cổng sau khi tài xế xác nhận trên ứng dụng.`);
    err.statusCode = 409;
    err.code = 'DRIVER_HANDOVER_PENDING';
    throw err;
  }
}

module.exports = { assertDriverHandedOver };
