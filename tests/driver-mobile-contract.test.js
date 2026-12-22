'use strict';
jest.mock('../src/middlewares/authenticate',()=>({authenticate:(req,res,next)=>{
 if(!req.headers['x-test-role'])return res.status(401).json({success:false});
 req.user={id:'driver-fixture',role:req.headers['x-test-role']};next();
}}));
jest.mock('../src/modules/trips/trips.service',()=>({getMyTrips:jest.fn(),getTripById:jest.fn()}));
jest.mock('../src/modules/trips/trip-insights',()=>({reportDriverTripIncident:jest.fn()}));
const express=require('express');const request=require('supertest');
const service=require('../src/modules/trips/trips.service');
const insights=require('../src/modules/trips/trip-insights');
const app=express();app.use(express.json());app.use('/api',require('../src/modules/trips/trips.routes'));
app.use((error,req,res,next)=>res.status(500).json({success:false}));
beforeEach(()=>jest.clearAllMocks());

test.each(['/api/driver/trips','/api/driver/transport-orders'])('mobile list alias %s preserves global summary and page data',async path=>{
 const summary={total:130,assigned:20,inProgress:50,unfinished:70,completed:50,cancelled:10};
 service.getMyTrips.mockResolvedValue({summary,total:50,page:2,limit:20,totalPages:3,trips:[],orders:[]});
 const response=await request(app).get(path+'?status=COMPLETED&page=2&limit=20').set('x-test-role','Driver');
 expect(response.status).toBe(200);expect(response.body.data.summary).toEqual(summary);expect(response.body.data.total).toBe(50);
 expect(service.getMyTrips).toHaveBeenCalledWith('driver-fixture',{status:'COMPLETED',page:'2',limit:'20'});
});
test.each(['/api/driver/trips/trip-fixture','/api/driver/transport-orders/trip-fixture'])('popup alias %s returns the selected booking cargo',async path=>{
 const trip={id:'trip-fixture',bookingId:'booking-fixture',containers:[{id:'container-fixture',cargoType:'General',grossWeightKg:31000,sealNumber:'S-02',currentYardLocation:'A01.02.02.2'}],history:[]};
 service.getTripById.mockResolvedValue(trip);
 const response=await request(app).get(path).set('x-test-role','Driver');
 expect(response.status).toBe(200);expect(response.body.data.order).toEqual(trip);expect(response.body.data.trip).toEqual(trip);
 expect(service.getTripById).toHaveBeenCalledWith('trip-fixture','driver-fixture');
});
test('trip list, detail and incident require a session before any service call',async()=>{
 expect((await request(app).get('/api/driver/trips')).status).toBe(401);
 expect((await request(app).get('/api/driver/transport-orders/trip-fixture')).status).toBe(401);
 expect((await request(app).post('/api/driver/trips/trip-fixture/incidents').send({})).status).toBe(401);
 expect(service.getMyTrips).not.toHaveBeenCalled();expect(service.getTripById).not.toHaveBeenCalled();expect(insights.reportDriverTripIncident).not.toHaveBeenCalled();
});
test('a carrier role cannot use the driver incident API',async()=>{
 const response=await request(app).post('/api/driver/trips/trip-fixture/incidents').set('x-test-role','Transport Company').send({});
 expect(response.status).toBe(403);expect(insights.reportDriverTripIncident).not.toHaveBeenCalled();
});
test('accepted incident response matches the APK report contract',async()=>{
 insights.reportDriverTripIncident.mockResolvedValue({id:'report-fixture',code:'SC-TEST'});
 const input={category:'YARD',urgency:'NORMAL',description:'Fixture for isolated API contract'};
 const response=await request(app).post('/api/driver/trips/trip-fixture/incidents').set('x-test-role','Driver').send(input);
 expect(response.status).toBe(201);expect(response.body).toEqual({success:true,data:{id:'report-fixture',code:'SC-TEST'}});
 expect(insights.reportDriverTripIncident).toHaveBeenCalledWith({id:'driver-fixture',role:'Driver'},'trip-fixture',input);
});
test('an ownership failure stays an API failure and cannot report success to APK',async()=>{
 insights.reportDriverTripIncident.mockRejectedValue(Object.assign(Error('Không tìm thấy chuyến.'),{statusCode:404}));
 const response=await request(app).post('/api/driver/trips/trip-fixture/incidents').set('x-test-role','Driver').send({});
 expect(response.status).toBe(404);expect(response.body.success).toBe(false);expect(response.body.data).toBeUndefined();
});
