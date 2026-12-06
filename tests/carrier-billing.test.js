jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn()}}));
jest.mock('../src/modules/yard/yard-shifting-charges',()=>({payosReady:jest.fn(()=>true),payosCall:jest.fn(),payosConfig:()=>({returnUrl:'https://demo.example/services'})}));
const {sequelize}=require('../src/config/database');
const svc=require('../src/modules/carrier-billing/billing.service');
beforeEach(()=>jest.clearAllMocks());
test('billing no longer exposes email scheduling',()=>{
 expect(svc.nextMonthly).toBeUndefined();expect(svc.preferences).toBeUndefined();
});
test('missing company membership is denied rather than returning global billing',async()=>{
 sequelize.query.mockResolvedValue([]);
 await expect(svc.company({id:'user'})).rejects.toMatchObject({statusCode:403});
});
test('receipt rejects invalid kind and cannot disclose another company transaction',async()=>{
 await expect(svc.receipt({id:'user'},'invalid','11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:422});
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([{name:'A'}]).mockResolvedValueOnce([]);
 await expect(svc.receipt({id:'user'},'dwell','11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:404});
 expect(sequelize.query.mock.calls[2][1].replacements.cid).toBe('company-a');
});
test('receipt uses persisted payment status and reference without inventing tax invoice',async()=>{
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([{name:'A',taxCode:'DEMO'}])
 .mockResolvedValueOnce([{id:'charge',amount:50000,status:'PAID',reference:'BANK-REF',paidAt:'2026-12-06'}]);
 const r=await svc.receipt({id:'user'},'dwell','11111111-1111-1111-1111-111111111111');
 expect(r).toMatchObject({amount:50000,status:'PAID',reference:'BANK-REF'});
 expect(r.notice).toContain('Không thay thế hóa đơn điện tử');
});
test('overview scopes every financial query to company and bounds pagination',async()=>{
 sequelize.query.mockResolvedValue([]);
 await svc.overview('company-a',2);
 expect(sequelize.query).toHaveBeenCalledTimes(4);
 for(const [sql,opts] of sequelize.query.mock.calls){expect(sql).toContain(':cid');expect(opts.replacements.cid).toBe('company-a');}
 await expect(svc.overview('company-a',-1)).rejects.toMatchObject({statusCode:422});
});
test('cannot create payment for another company',async()=>{
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([]);
 sequelize.transaction.mockImplementation(fn=>fn({}));
 await expect(svc.payment({id:'user'},'11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:404});
 expect(sequelize.query.mock.calls[1][1].replacements.cid).toBe('company-a');
});
test('PayOS returns directly to the correct company payment page',()=>{
 const urls=svc.paymentReturnUrls('dwell','charge-id');
 const url=new URL(urls.returnUrl);
 expect(url.pathname).toBe('/carrier-billing');expect(url.searchParams.get('paymentId')).toBe('charge-id');
 expect(url.searchParams.get('paymentKind')).toBe('dwell');expect(urls.cancelUrl).toBe(urls.returnUrl);
});
test('automatic payment check never creates a link and cannot check another company charge',async()=>{
 const gateway=require('../src/modules/yard/yard-shifting-charges');
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([]);
 await expect(svc.syncPayment({id:'user'},'11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:404});
 expect(gateway.payosCall).not.toHaveBeenCalled();
 expect(sequelize.query.mock.calls[1][1].replacements.cid).toBe('company-a');
});
test('automatic check settles only an exact gateway payment',async()=>{
 const gateway=require('../src/modules/yard/yard-shifting-charges');
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([{status:'PENDING',checkout_url:'https://pay.example',order_code:123,amount:25000}])
 .mockResolvedValueOnce([]).mockResolvedValueOnce([{status:'PAID'}]);
 gateway.payosCall.mockResolvedValue({status:'PAID',amountPaid:25000,transactions:[{reference:'bank-1'}]});
 await expect(svc.syncPayment({id:'user'},'11111111-1111-1111-1111-111111111111')).resolves.toEqual({status:'PAID'});
 expect(gateway.payosCall).toHaveBeenCalledWith('GET','/v2/payment-requests/123');
});
test('return query parameters cannot turn an underpaid transfer into paid',async()=>{
 const gateway=require('../src/modules/yard/yard-shifting-charges');
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([{status:'PENDING',checkout_url:'https://pay.example',order_code:123,amount:25000}]);
 gateway.payosCall.mockResolvedValue({status:'PAID',amountPaid:2000});
 await expect(svc.syncPayment({id:'user'},'11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:409});
 expect(sequelize.query).toHaveBeenCalledTimes(2);
});
test('cannot pay unreviewed or waived charges',async()=>{
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}]).mockResolvedValueOnce([{revision:0,exited_at:new Date(),calculated_fee_vnd:25000}]);
 sequelize.transaction.mockImplementation(fn=>fn({}));
 await expect(svc.payment({id:'user'},'11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:409});
});
test('gateway must confirm the full quoted amount before settling',async()=>{
 const gateway=require('../src/modules/yard/yard-shifting-charges');
 sequelize.query.mockResolvedValueOnce([{carrier_id:'company-a'}])
  .mockResolvedValueOnce([{revision:1,exited_at:new Date(),calculated_fee_vnd:25000}])
  .mockResolvedValueOnce([]).mockResolvedValueOnce([{amount:25000,status:'PENDING',checkout_url:'https://pay.example',order_code:123}]);
 sequelize.transaction.mockImplementation(fn=>fn({}));
 gateway.payosCall.mockResolvedValue({status:'PAID',amountPaid:2000});
 await expect(svc.payment({id:'user'},'11111111-1111-1111-1111-111111111111')).rejects.toMatchObject({statusCode:409});
 expect(sequelize.query.mock.calls.some(([sql])=>sql.includes("SET status='PAID'"))).toBe(false);
});
test('review forbids arbitrary discount amounts and repeat decisions',async()=>{
 const dwell=require('../src/modules/booking-dispatch/vehicle-dwell');
 sequelize.query.mockResolvedValue([]);
 await expect(dwell.review('11111111-1111-1111-1111-111111111111','actor',{revision:0,amountVnd:10000,reason:'discount'})).rejects.toBeDefined();
 const sql=sequelize.query.mock.calls[0][0];
 expect(sql).toContain(':amountVnd IN (0, calculated_fee_vnd)');
 expect(sql).toContain('AND revision=0');
});
