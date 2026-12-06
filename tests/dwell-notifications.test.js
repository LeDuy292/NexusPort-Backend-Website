jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),QueryTypes:{SELECT:'SELECT',UPDATE:'UPDATE'}}}));
jest.mock('../src/config/socket',()=>({getIO:jest.fn(()=>null)}));
jest.mock('../src/modules/shipping-line/shippingLine.service',()=>({}));
jest.mock('../src/modules/document-workflow/documentEvents',()=>({recordDocumentEvent:jest.fn()}));
const {sequelize}=require('../src/config/database');
const svc=require('../src/modules/cargo-notifications/cargoNotification.service');
beforeEach(()=>{jest.clearAllMocks();sequelize.query.mockResolvedValue([]);});
test('company query cannot expose another user dwell payment notification',async()=>{
 await svc.getNotifications({userId:'viewer',companyId:'different-company'});
 for(const [sql,{replacements}] of sequelize.query.mock.calls){
  expect(sql).toContain("event_type IS DISTINCT FROM 'VehicleDwellPaymentDue' OR recipient_user_id=:billingViewer");
  expect(replacements.billingViewer).toBe('viewer');
 }
});
test('read-all keeps per-user payment notifications private',async()=>{
 await svc.markAllAsRead({userId:'viewer',companyId:'different-company'});
 expect(sequelize.query.mock.calls[0][0]).toContain('recipient_user_id=:billingViewer');
 expect(sequelize.query.mock.calls[0][1].replacements.billingViewer).toBe('viewer');
});
test('cannot mark another user payment notice read by guessing ID',async()=>{
 sequelize.query.mockResolvedValue([[]]);
 await svc.markAsRead('notice','viewer');
 expect(sequelize.query.mock.calls[0][0]).toContain('recipient_user_id=:userId');
 expect(sequelize.query.mock.calls[0][1].replacements.userId).toBe('viewer');
});
