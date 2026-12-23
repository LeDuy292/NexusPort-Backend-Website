'use strict';
const normalize = value => String(value || '').trim().toLowerCase();
function synchronizedBookingStatus(source, existing) {
  const approval = source.approvalStatus == null ? null : normalize(source.approvalStatus);
  const paidReady = normalize(source.status) === 'ready' || source.portBillPaid === true || normalize(source.paymentStatus) === 'paid';
  // Dispatcher đã xác nhận đơn dịch vụ (approval_status = APPROVED, chỉ đặt qua bước Dispatcher duyệt & gửi phí):
  // lịch hẹn cổng của đơn được duyệt theo, kể cả lịch đang chờ. Thanh toán hay gán xe một mình không bao giờ duyệt lịch.
  if (existing && normalize(existing.status) === 'pending') {
    return approval === 'approved' && ['approved', 'ready'].includes(normalize(source.status)) ? (paidReady ? 'ready' : 'approved') : 'pending';
  }
  if (approval != null && !['approved', 'not_required'].includes(approval)) return 'pending';
  if (!['approved', 'ready'].includes(normalize(source.status))) return 'pending';
  return paidReady ? 'ready' : 'approved';
}
module.exports = { synchronizedBookingStatus };
