'use strict';
const {matchRegistration}=require('../src/modules/booking-dispatch/manifest-booking-source');
const trip={containerNo:'CMAU4012030',direction:'EXPORT',eportOrderId:'order-current',eportDraftId:'draft-current',blNumber:'BL-CURRENT'};
test('an explicit order selects its own consignment even when a newer trip uses the same container',()=>{
 const other={...trip,eportOrderId:'order-newer',eportDraftId:'draft-newer',blNumber:'BL-OTHER'};
 expect(matchRegistration({containerNumber:trip.containerNo,direction:'EXPORT',eportOrderId:'draft-current'},[other,trip])).toBe(trip);
});
test('equipment identity and opposite-direction registrations cannot substitute for an exact B/L',()=>{
 const booking={containerNumber:trip.containerNo,direction:'IMPORT',blNumber:'BL-CURRENT'};
 expect(matchRegistration(booking,[trip])).toBeNull();
 expect(matchRegistration({...booking,direction:'EXPORT',blNumber:'BL-OTHER'},[trip])).toBeNull();
 expect(matchRegistration({containerNumber:trip.containerNo,direction:'EXPORT'},[trip])).toBeNull();
});
test('ambiguous registrations require reconciliation instead of selecting the newest order',()=>{
 expect(matchRegistration({containerNumber:trip.containerNo,direction:'EXPORT',blNumber:'BL-CURRENT'},[trip,{...trip,eportOrderId:'other'}])).toBeNull();
});
test('legacy manifest cargoDeclarationId identifies the same exact B/L',()=>{
 expect(matchRegistration({containerId:trip.containerNo,direction:'EXPORT',cargoDeclarationId:' bl-current '},[trip])).toBe(trip);
});
test('a reused container linked to its previous consignment order switches to the order of this B/L',()=>{
 const previous={containerNo:'EGHU7701010',direction:'IMPORT',eportOrderId:'order-old',eportDraftId:'order-old',blNumber:'BL-198782233'};
 const current={containerNo:'EGHU7701010',direction:'IMPORT',eportOrderId:'order-new',eportDraftId:'order-new',blNumber:'BL-23-26'};
 const booking={containerId:'EGHU7701010',direction:'IMPORT',operation:'Pickup',cargoDeclarationId:'BL-23-26',eportOrderId:'order-old'};
 expect(matchRegistration(booking,[previous,current])).toBe(current);
 expect(matchRegistration({...booking,cargoDeclarationId:'BL-198782233'},[previous,current])).toBe(previous);
 expect(matchRegistration({...booking,cargoDeclarationId:'BL-UNKNOWN'},[previous,current])).toBeNull();
});
