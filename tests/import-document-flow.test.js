'use strict';
// Execute real import business services; isolate persistence and external notifications.
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn(fn=>fn({}))}}));
jest.mock('../src/modules/shipping-line/shippingLine.service',()=>({checkEdoEligibility:jest.fn(),issueEdo:jest.fn()}));
jest.mock('../src/modules/shipping-line/shippingLine.repository',()=>({findDo:jest.fn(async()=>null)}));
jest.mock('../src/modules/document-workflow/documentEvents',()=>({recordDocumentEvent:jest.fn(),getDocumentEvents:jest.fn(async()=>[])}));
jest.mock('../src/modules/document-workflow/companyNotify',()=>({notifyDoIssued:jest.fn()}));
const {sequelize}=require('../src/config/database');
const lineService=require('../src/modules/shipping-line/shippingLine.service');
const service=require('../src/modules/import-documents/importDocuments.service');
const line={id:'line-1',role:'Shipping Line',username:'test-line'};
const company={id:'company-user',role:'Transport Company'};
let row, linkFails;
beforeEach(()=>{
  jest.clearAllMocks(); linkFails=false;
  row={id:'file-1',line_user_id:line.id,status:'RECEIVED',bl_number:'BL-TEST',notice_version:1,version:1,
    consignee_company_id:'company-1',consignee_company_name:'Test Importer',consignee:'Test Importer',shipper:'Test Shipper',
    reconciled_at:null,eta:new Date(Date.now()+86400000),containers:[{containerNumber:'CSQU3054383',sealNumber:'SEAL',isoType:'20GP',grossWeightKg:18000}],
    bl_type:'Original',notice:{freeTime:{demDays:7},cargo:{containerCount:1}},release_check:{}};
  sequelize.query.mockImplementation(async(sql,{replacements:r={}}={})=>{
    if(sql.includes('FROM import_shipments s'))return [{...row}];
    if(sql.includes('FROM carrier_users'))return [{carrier_id:company.id==='company-user'?'company-1':'foreign'}];
    if(sql.startsWith('UPDATE container_visits')){if(linkFails)throw Error('Injected ePort storage failure'); return [[],{rowCount:1}];}
    if(sql.startsWith('UPDATE import_shipments')){
      if(sql.includes("status = 'NOTICE_SENT'")){row.status='NOTICE_SENT';row.notice=JSON.parse(r.n)}
      if(sql.includes("status = 'CONFIRMED'"))row.status='CONFIRMED';
      if(sql.includes("status = 'MISMATCH'"))row.status='MISMATCH';
      if(sql.includes("reconciled_at = now()"))row.reconciled_at=new Date();
      if(sql.includes("reconciled_at = NULL"))row.reconciled_at=null;
      if(r.s)row.status=r.s;
      if(r.c)row.release_check=JSON.parse(r.c);
      if(sql.includes("status = 'DO_ISSUED'")){row.status='DO_ISSUED';row.do_number=r.n}
      return [[],{rowCount:1}];
    }
    return [];
  });
  lineService.checkEdoEligibility.mockResolvedValue({eligible:true,reasons:[],criteria:{}});
  lineService.issueEdo.mockResolvedValue({edoNumber:'DO-TEST',blNumber:row.bl_number,containers:row.containers});
});
const confirmation=()=>({noticeVersion:1,invoiceInfo:{companyName:'Test Importer',taxCode:'TEST',address:'Address',email:'test@example.invalid'},contactInfo:{name:'Tester',phone:'0900000000'},freeTimeAcknowledged:true});
test('import happy path: reconcile, notice, confirm, request D/O, verify and issue with ePort link',async()=>{
  await service.reconcile(row.id,{manifestBill:{shipper:row.shipper,consignee:row.consignee,containers:row.containers}},line);
  expect(row.reconciled_at).toBeTruthy();
  await service.sendArrivalNotice(row.id,{},line); expect(row.status).toBe('NOTICE_SENT');
  await service.confirmNotice(row.id,confirmation(),company); expect(row.status).toBe('CONFIRMED');
  await service.requestDo(row.id,company); expect(row.release_check.requestedAt).toBeTruthy();
  await service.verifyRelease(row.id,line); expect(row.status).toBe('RELEASE_VERIFIED');
  const result=await service.issueDo(row.id,{},line);
  expect(result).toMatchObject({status:'DO_ISSUED',doNumber:'DO-TEST'});
  expect(sequelize.query.mock.calls.some(([sql])=>sql.includes('INSERT INTO container_visit_access'))).toBe(true);
});
test('a seal mismatch blocks arrival notice',async()=>{
  await service.reconcile(row.id,{manifestBill:{shipper:row.shipper,consignee:row.consignee,containers:[{...row.containers[0],sealNumber:'WRONG'}]}},line);
  expect(row.status).toBe('MISMATCH');
  await expect(service.sendArrivalNotice(row.id,{},line)).rejects.toMatchObject({statusCode:409});
});
test('notice cannot be sent before reconciliation',async()=>{
  await expect(service.sendArrivalNotice(row.id,{},line)).rejects.toMatchObject({statusCode:409});
});
test('an old notice version cannot be confirmed',async()=>{
  row.status='NOTICE_SENT'; row.notice_version=2;
  await expect(service.confirmNotice(row.id,confirmation(),company)).rejects.toMatchObject({statusCode:409});
});
test('invalid invoice email cannot be confirmed',async()=>{
  row.status='NOTICE_SENT'; const body=confirmation();body.invoiceInfo.email='invalid';
  await expect(service.confirmNotice(row.id,body,company)).rejects.toMatchObject({statusCode:400});
});
test('confirmation locks after requesting D/O',async()=>{
  row.status='CONFIRMED';row.release_check={requestedAt:new Date().toISOString()};
  await expect(service.confirmNotice(row.id,confirmation(),company)).rejects.toMatchObject({statusCode:409});
});
test('unpaid fees block release',async()=>{
  row.status='CONFIRMED';lineService.checkEdoEligibility.mockResolvedValue({eligible:false,reasons:['Unpaid fees']});
  await service.verifyRelease(row.id,line);expect(row.status).toBe('CONFIRMED');expect(row.release_check.eligible).toBe(false);
});
test('a third party without authorization cannot receive release',async()=>{
  row.status='CONFIRMED';row.consignee='Another Importer';
  await service.verifyRelease(row.id,line);expect(row.status).toBe('CONFIRMED');expect(row.release_check.eligible).toBe(false);
});
test('company accounts cannot issue D/O',async()=>{
  row.status='RELEASE_VERIFIED';await expect(service.issueDo(row.id,{},company)).rejects.toMatchObject({statusCode:403});
});
test('an unverified shipment cannot issue D/O',async()=>{
  row.status='CONFIRMED';await expect(service.issueDo(row.id,{},line)).rejects.toMatchObject({statusCode:409});
  expect(lineService.issueEdo).not.toHaveBeenCalled();
});
test('ePort linking failure must not produce an unqualified successful D/O completion',async()=>{
  row.status='RELEASE_VERIFIED';linkFails=true;
  await expect(service.issueDo(row.id,{},line)).rejects.toThrow('Injected ePort storage failure');
  expect(row.status).toBe('RELEASE_VERIFIED');
  const {notifyDoIssued}=require('../src/modules/document-workflow/companyNotify');
  expect(notifyDoIssued).not.toHaveBeenCalled();
});

test('D/O insertion, ePort writes and shipment completion use the same transaction',async()=>{
  row.status='RELEASE_VERIFIED';
  await service.issueDo(row.id,{},line);
  const transaction=lineService.issueEdo.mock.calls[0][2].transaction;
  expect(transaction).toBeTruthy();
  const writes=sequelize.query.mock.calls.filter(([sql])=>sql.startsWith('UPDATE container_visits')||sql.includes('INSERT INTO container_visit_access')||sql.includes("SET status = 'DO_ISSUED'"));
  expect(writes).toHaveLength(3);
  for(const [,options] of writes)expect(options.transaction).toBe(transaction);
});

test('retrying a completed request returns the existing D/O without issuing a duplicate',async()=>{
  row.status='DO_ISSUED';row.do_number='DO-TEST';
  const repo=require('../src/modules/shipping-line/shippingLine.repository');
  repo.findDo.mockResolvedValueOnce({edoNumber:'DO-TEST',blNumber:row.bl_number,containers:row.containers});
  await expect(service.issueDo(row.id,{},line)).resolves.toMatchObject({doNumber:'DO-TEST'});
  expect(lineService.issueEdo).not.toHaveBeenCalled();
});
