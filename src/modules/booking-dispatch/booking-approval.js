'use strict';
const normalize = value => String(value || '').trim().toLowerCase();
function synchronizedBookingStatus(source, existing) {
  // Transport assignment and payment never grant appointment approval.
  if (existing && normalize(existing.status) === 'pending') return 'pending';
  if (source.approvalStatus != null && !['approved', 'not_required'].includes(normalize(source.approvalStatus))) return 'pending';
  if (!['approved', 'ready'].includes(normalize(source.status))) return 'pending';
  return normalize(source.status) === 'ready' || source.portBillPaid === true || normalize(source.paymentStatus) === 'paid' ? 'ready' : 'approved';
}
module.exports = { synchronizedBookingStatus };
