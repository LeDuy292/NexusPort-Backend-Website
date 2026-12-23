'use strict';
const normalized = value => String(value || '').trim().toUpperCase();
function matchRegistration(booking, registrations) {
  const number = normalized(booking.containerNumber || booking.containerId);
  const blNumber = booking.blNumber || booking.cargoDeclarationId;
  const direction = booking.direction === 'IMPORT' || booking.operation === 'Pickup' ? 'IMPORT' : 'EXPORT';
  // Equipment identity alone never identifies the consignment being collected.
  const sameEquipment = registrations.filter(trip => trip.containerNo === number && trip.direction === direction);
  const sameBl = trip => Boolean(blNumber && trip.blNumber && normalized(blNumber) === normalized(trip.blNumber));
  const conflictsBl = trip => Boolean(blNumber && trip.blNumber && normalized(blNumber) !== normalized(trip.blNumber));
  if (booking.eportOrderId) {
    const linked = sameEquipment.filter(trip => [trip.eportOrderId, trip.eportDraftId].includes(String(booking.eportOrderId)));
    // A linked order of a different consignment (e.g. the previous visit of a reused container) is not this booking's order.
    if (linked.length === 1 && !conflictsBl(linked[0])) return linked[0];
    if (!linked.length || !blNumber) return null;
  }
  const candidates = sameEquipment.filter(sameBl);
  return candidates.length === 1 ? candidates[0] : null;
}
module.exports = { matchRegistration };
