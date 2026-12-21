'use strict';

const { sequelize } = require('../../config/database');

/**
 * Trạng thái bàn giao của tài xế cho một container: nhân viên bãi chỉ được điều khiển thiết bị
 * và chuẩn bị xuất cổng sau khi tài xế đã đến điểm giao nhận (driver_route_progress.arrived_at của lượt Gate In gần nhất).
 * Tài xế không phải xác nhận tình trạng container nữa; bản ghi xác nhận cũ
 * (container_confirmation_audits) vẫn được chấp nhận để các lượt đã làm trước đó không bị chặn.
 * Container không gắn với lệnh xe nào (lệnh bãi tạo tay) không có tài xế để chờ nên không bị yêu cầu.
 * @returns {{ required: boolean, ready: boolean, bookingId?: string }}
 */
async function getDriverHandoverStatus(containerNo, bookingCode = '') {
  const contNo = String(containerNo || '').trim().toUpperCase();
  if (!contNo) return { required: false, ready: true };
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
      FROM gate_transactions g JOIN bookings b ON b.id=g.booking_id
     WHERE upper(trim(g.container_number)) = :contNo AND g.gate_type = 'gate_in' AND g.status = 'completed'
       AND g.booking_id IS NOT NULL
       AND (:bookingCode = '' OR upper(b.booking_code)=:bookingCode)
       AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=g.booking_id
         AND x.gate_type='gate_out' AND x.status='completed' AND x.checked_at>=g.checked_at)
       AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.target_id=g.booking_id AND a.action='MANUAL_COMPLETE_FLOW')
     ORDER BY g.checked_at DESC LIMIT 1`,
  { replacements: { contNo, bookingCode: String(bookingCode || '').trim().toUpperCase() }, type: sequelize.QueryTypes.SELECT });
  if (!row) return { required: Boolean(bookingCode), ready: !bookingCode };
  return { required: true, ready: Boolean(row.confirmed), bookingId: row.bookingId };
}

async function assertDriverHandedOver(containerNo, bookingCode = '') {
  const status = await getDriverHandoverStatus(containerNo, bookingCode);
  if (status.required && !status.ready) {
    const contNo = String(containerNo || '').trim().toUpperCase();
    const err = new Error(`Tài xế chưa đến điểm giao nhận container ${contNo}. Chưa thể điều khiển thiết bị hay chuẩn bị xuất cổng cho đến khi tài xế xác nhận đã đến trên ứng dụng.`);
    err.statusCode = 409;
    err.code = 'DRIVER_HANDOVER_PENDING';
    throw err;
  }
}

module.exports = { assertDriverHandedOver, getDriverHandoverStatus };
