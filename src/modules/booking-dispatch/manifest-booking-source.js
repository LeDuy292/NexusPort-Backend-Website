'use strict';
const normalized = value => String(value || '').trim().toUpperCase();
function matchRegistration(booking, registrations) {
  const number = normalized(booking.containerNumber || booking.containerId);
  // Equipment identity alone never identifies the consignment being collected.
  const candidates = registrations.filter(trip => trip.containerNo === number
    && trip.direction === (booking.direction === 'IMPORT' || booking.operation === 'Pickup' ? 'IMPORT' : 'EXPORT')
    && (booking.eportOrderId ? [trip.eportOrderId,trip.eportDraftId].includes(String(booking.eportOrderId))
      : Boolean(booking.blNumber && trip.blNumber && normalized(booking.blNumber) === normalized(trip.blNumber))));
  return candidates.length === 1 ? candidates[0] : null;
}
module.exports = { matchRegistration };
