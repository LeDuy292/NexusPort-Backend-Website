'use strict';
const { normalizeYardPosition } = require('../../utils/yard-position');
const EARLY_ARRIVAL_DAYS = 3;
const POLICY = { earlyArrivalMinutes: EARLY_ARRIVAL_DAYS * 24 * 60, lateGraceMinutes: 10, callResponseMinutes: 10 };
const fail = (message, statusCode = 409) => Object.assign(new Error(message), { statusCode });
const activeBooking = booking => ['approved', 'ready'].includes(booking.status.toLowerCase());
function checkArrival(booking, now = new Date()) {
  if (!activeBooking(booking)) throw fail('Booking chưa được duyệt hoặc không còn chờ điều phối.');
  if (now.getTime() < Date.parse(booking.appointmentStart) - POLICY.earlyArrivalMinutes * 60000) {
    throw fail(`Có thể xác nhận từ ${EARLY_ARRIVAL_DAYS} ngày trước giờ hẹn.`);
  }
}
function decorate(booking, now = new Date(), yard) {
  const dispatch = booking.dispatch;
  const active = activeBooking(booking);
  const effective = dispatch?.status === 'withdrawn' ? null : dispatch;
  const start = Date.parse(booking.appointmentStart);
  const time = now.getTime();
  const withinArrivalWindow = time >= start - POLICY.earlyArrivalMinutes * 60000;
  const lateAt = effective?.arrivedAt ? Date.parse(effective.arrivedAt) : time;
  const isLate = lateAt > start + POLICY.lateGraceMinutes * 60000;
  const held = effective?.holdUntil && Date.parse(effective.holdUntil) > time;
  const blockReasons = [];
  const waiting = !['called','acknowledged'].includes(effective?.status) && active;
  if (waiting) {
    if (!withinArrivalWindow) blockReasons.push('Chưa tới thời gian được gọi: từ 3 ngày trước giờ hẹn.');
    if (!effective || effective.status === 'arrived') blockReasons.push('Tài xế chưa xác nhận sẵn sàng vào cổng.');
    if (held) blockReasons.push('Điều độ đang yêu cầu xe chờ thêm.');
    if (booking.pickupBlockReason) blockReasons.push(booking.pickupBlockReason);
    if (booking.fleetBusy) blockReasons.push('Tài xế hoặc xe đang có một lệnh khác chưa kết thúc.');
    if (yard?.available === 0) blockReasons.push('Bãi đã hết chỗ hoặc đã giữ chỗ cho các xe được gọi.');
    if (booking.admissionBlockReason && !blockReasons.includes(booking.admissionBlockReason)) blockReasons.push(booking.admissionBlockReason);
  }
  const automaticBlockReasons = waiting && yard?.automatic === false ? ['Điều phối tự động đang tạm dừng; chờ điều độ bật lại hoặc gọi thủ công.'] : [];
  if (waiting && ['call_expired','entry_expired','released'].includes(effective?.action)) automaticBlockReasons.push('Lệnh trước đã hết hạn hoặc bị thu hồi; cần điều độ gọi lại.');
  return { ...booking, description: normalizeYardPosition(booking.description), dispatch, coordination: {
    isLate,
    canArrive: active && !effective && withinArrivalWindow,
    canCall: Boolean(active && effective?.status === 'ready' && !held && withinArrivalWindow && !blockReasons.length),
    canAcknowledge: Boolean(active && effective?.status === 'called' && Date.parse(effective.callExpiresAt) > time),
    isHeld: Boolean(held),
    blockReasons, automaticBlockReasons,
  } };
}
function checkCall(booking, now = new Date()) {
  // The last background failure is a display diagnostic, never a new guard:
  // re-evaluate live conditions so a repaired route can be retried immediately.
  const coordination = decorate({ ...booking, admissionBlockReason: null }, now).coordination;
  if (!coordination.canCall) {
    if (coordination.blockReasons.length) throw fail(coordination.blockReasons[0]);
    throw fail(`Chỉ gọi xe đã sẵn sàng, từ ${EARLY_ARRIVAL_DAYS} ngày trước giờ hẹn và không trong thời gian chờ thêm.`);
  }
}
function expectedVersion(input) {
  if (!Number.isInteger(input) || input < 0) throw fail('Thiếu phiên bản điều phối. Vui lòng tải lại.', 422);
  return input;
}
module.exports = { POLICY, fail, activeBooking, decorate, checkArrival, checkCall, expectedVersion };
