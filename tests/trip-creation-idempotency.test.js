jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn(),QueryTypes:{SELECT:'SELECT'}}}));
jest.mock('../src/models/TransportTrip',()=>({TransportTrip:{findOne:jest.fn(),create:jest.fn()},TransportTripHistory:{create:jest.fn()},NEXT_STATUS_MAP:{},TRIP_STATUS_ORDER:{}}));
jest.mock('../src/config/socket',()=>({emitTripAssigned:jest.fn(),emitTripStatusUpdated:jest.fn()}));
const {sequelize}=require('../src/config/database');const {TransportTrip,TransportTripHistory}=require('../src/models/TransportTrip');const {emitTripAssigned}=require('../src/config/socket');const {createTrip}=require('../src/modules/trips/trips.service');
const tx={afterCommit:jest.fn()};
beforeEach(()=>{jest.clearAllMocks();sequelize.query.mockResolvedValue([]);sequelize.transaction.mockImplementation(callback=>callback(tx));});
test('concurrent dashboard/list replay reuses the booking trip under the booking row lock',async()=>{
 TransportTrip.findOne.mockResolvedValue({id:'existing-trip',driver_id:'driver',status:'Assigned'});
 const result=await createTrip({bookingId:'booking',driverId:'driver'});
 expect(result.id).toBe('existing-trip');expect(TransportTrip.create).not.toHaveBeenCalled();expect(TransportTripHistory.create).not.toHaveBeenCalled();
 expect(sequelize.query.mock.calls[0][0]).toContain('FOR UPDATE');expect(TransportTrip.findOne.mock.calls[0][0].transaction).toBe(tx);
});
test('new trip and assignment history commit together before emitting realtime',async()=>{
 TransportTrip.findOne.mockResolvedValue(null);TransportTrip.create.mockResolvedValue({id:'new-trip',driver_id:'driver',status:'Assigned'});
 await createTrip({bookingId:'booking',driverId:'driver'});
 expect(TransportTrip.create.mock.calls[0][1].transaction).toBe(tx);expect(TransportTripHistory.create.mock.calls[0][1].transaction).toBe(tx);
 expect(emitTripAssigned).not.toHaveBeenCalled();expect(tx.afterCommit).toHaveBeenCalledTimes(1);tx.afterCommit.mock.calls[0][0]();expect(emitTripAssigned).toHaveBeenCalledTimes(1);
});
test('replay cannot silently reassign a trip already owned by another driver',async()=>{
 TransportTrip.findOne.mockResolvedValue({id:'existing',driver_id:'other-driver',status:'Assigned'});
 await expect(createTrip({bookingId:'booking',driverId:'driver'})).rejects.toThrow('tài xế khác');expect(TransportTrip.create).not.toHaveBeenCalled();
});
