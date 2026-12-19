'use strict';
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn()}}));
const {sequelize}=require('../src/config/database');
const repo=require('../src/modules/shipping-line/shippingLine.repository');
const service=require('../src/modules/shipping-line/shippingLine.service');
const number='CMAU4012030';
const order=(bl,status='ISSUED',validUntil='2039-12-31 23:59')=>({blNumber:bl,status,validUntil,containers:[{containerNumber:number}]});
beforeEach(()=>{sequelize.query.mockReset().mockResolvedValue([{bl:'BL-CURRENT'}]);jest.spyOn(repo,'listDos').mockResolvedValue([order('BL-CURRENT')]);});
afterEach(()=>{jest.restoreAllMocks();jest.useRealTimers();});
test('the current booked B/L controls release even if the same equipment appears on another newer D/O',async()=>{
 repo.listDos.mockResolvedValue([order('BL-OTHER','HELD'),order('BL-CURRENT')]);
 const transaction={id:'parent'};
 await expect(service.verifyEdoForGateOut(number,{transaction,bookingId:'booking'})).resolves.toMatchObject({canGateOut:true,edo:{blNumber:'BL-CURRENT'}});
 expect(repo.listDos).toHaveBeenCalledWith({transaction});
 expect(sequelize.query).toHaveBeenCalledTimes(1); // No unrelated shipping-state hydration/pool acquisition.
 expect(sequelize.query.mock.calls[0][1]).toMatchObject({transaction,replacements:{bookingId:'booking'}});
});
test.each(['HELD','PENDING','CANCELLED'])('%s D/O never grants pickup release',async status=>{
 repo.listDos.mockResolvedValue([order('BL-CURRENT',status)]);
 expect((await service.verifyEdoForGateOut(number)).canGateOut).toBe(false);
});
test('missing/ambiguous source and missing validity fail closed',async()=>{
 sequelize.query.mockResolvedValueOnce([]);
 expect((await service.verifyEdoForGateOut(number)).canGateOut).toBe(false);
 sequelize.query.mockResolvedValueOnce([{bl:'A'},{bl:'B'}]);
 expect((await service.verifyEdoForGateOut(number)).canGateOut).toBe(false);
 repo.listDos.mockResolvedValue([order('BL-CURRENT','ISSUED',null)]);
 expect((await service.verifyEdoForGateOut(number)).status).toBe('EDO_INVALID_VALIDITY');
});
test('validity uses Vietnam time even on a UTC application host',async()=>{
 jest.useFakeTimers().setSystemTime(new Date('2026-12-19T15:30:00Z'));
 repo.listDos.mockResolvedValue([order('BL-CURRENT','ISSUED','2026-12-19 22:00')]);
 expect((await service.verifyEdoForGateOut(number)).status).toBe('EDO_EXPIRED');
});
