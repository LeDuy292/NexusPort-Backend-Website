jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn()}}));
jest.mock('../src/models/TransportTrip',()=>({TransportTrip:{findOne:jest.fn()},TransportTripHistory:{create:jest.fn()},NEXT_STATUS_MAP:{},TRIP_STATUS_ORDER:{Assigned:0,Acknowledged:1}}));
jest.mock('../src/config/socket',()=>({emitTripAssigned:jest.fn(),emitTripStatusUpdated:jest.fn()}));
const {sequelize}=require('../src/config/database');
const {TransportTrip,TransportTripHistory}=require('../src/models/TransportTrip');
const {acknowledgeTrip}=require('../src/modules/trips/trips.service');
beforeEach(()=>{jest.clearAllMocks();sequelize.transaction.mockImplementation(fn=>fn({LOCK:{UPDATE:'UPDATE'}}));});
test.each(['pending','rejected','canceled',null])('legacy accept-trip API rejects booking %s without changing trip or emitting history',async status=>{
 const trip={booking_id:'booking',status:'Assigned',save:jest.fn()};
 TransportTrip.findOne.mockResolvedValue(trip);sequelize.query.mockResolvedValue(status?[{status}]:[]);
 await expect(acknowledgeTrip('trip','driver')).rejects.toMatchObject({statusCode:409});
 expect(trip.save).not.toHaveBeenCalled();expect(TransportTripHistory.create).not.toHaveBeenCalled();
 expect(sequelize.query.mock.calls[0][0]).toContain('FOR UPDATE');
});
