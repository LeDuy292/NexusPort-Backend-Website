'use strict';
jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn(),transaction:jest.fn(fn=>fn({}))}}));
jest.mock('../src/modules/shipping-line/shippingLine.service',()=>({validateContainerNumberISO:jest.fn(()=>({isValid:true})),getVoyages:jest.fn(),createBillOfLading:jest.fn()}));
jest.mock('../src/modules/shipping-line/shippingLine.repository',()=>({listBls:jest.fn(),updateBl:jest.fn()}));
jest.mock('../src/modules/import-documents/importDocuments.service',()=>({}));
jest.mock('../src/modules/document-workflow/companyNotify',()=>({findCompany:jest.fn(),notifyBlIssuedExport:jest.fn()}));
const {sequelize}=require('../src/config/database');
const lineService=require('../src/modules/shipping-line/shippingLine.service');
const repo=require('../src/modules/shipping-line/shippingLine.repository');
const notify=require('../src/modules/document-workflow/companyNotify');
const service=require('../src/modules/bl-import/blImport.service');
const actor={id:'line',role:'Shipping Line',username:'test'};
const options={blType:'Original',freightTerms:'Prepaid'};
let manifest, physical, currentPosition;
beforeEach(()=>{
  jest.clearAllMocks();physical='expected';currentPosition=false;
  manifest={id:'manifest',status:'SUBMITTED',direction:'EXPORT',voyageNumber:'TEST-001',vesselName:'Test Vessel',bills:[{blNumber:'BL-TEST-001',shipper:'Test Exporter',consignee:'Test Importer',containers:[{containerNumber:'CSQU3054383',sealNumber:'REAL-SEAL',isoType:'20GP',grossWeightKg:18000}]}]};
  repo.listBls.mockResolvedValue([]);notify.findCompany.mockResolvedValue({id:'company'});
  lineService.getVoyages.mockResolvedValue([{voyageNumber:'TEST-001',vesselName:'Test Vessel',pol:'VNDAD',pod:'JPTYO'}]);
  sequelize.query.mockImplementation(async(sql)=>{
    if(sql.includes('FROM shipping_manifests'))return [{payload:manifest}];
    if(sql.includes('SELECT company_name FROM carriers'))return [{company_name:'Test Exporter'}];
    if(sql.includes('FROM export_voyages v'))return [{id:'voyage',mine:true}];
    if(sql.startsWith('INSERT INTO export_bookings'))return [{id:'booking'}];
    if(sql.includes('SELECT ct.id AS container_id'))return [{container_id:'container',declaration_id:'declaration',cargo_type:'general'}];
    if(sql.startsWith('INSERT INTO export_booking_containers'))return [{id:'item'}];
    if(sql.includes('SELECT count(*)::int AS n'))return [{n:1,types:['20GP']}];
    if(sql.includes('UPDATE containers')&&sql.includes("SET status = 'expected'"))physical='expected';
    if(sql.includes('UPDATE container_positions SET is_current = false'))currentPosition=false;
    return [];
  });
});
const issue=()=>service.issue('manifest','BL-TEST-001',options,actor);
test('export manifest creates an ePort source, issues B/L and notifies shipper',async()=>{
  await expect(issue()).resolves.toMatchObject({direction:'EXPORT',blNumber:'BL-TEST-001',undeclaredContainers:[]});
  expect(lineService.createBillOfLading).toHaveBeenCalled();expect(notify.notifyBlIssuedExport).toHaveBeenCalled();
});
test('draft manifests cannot issue B/L',async()=>{
  manifest.status='DRAFT';await expect(issue()).rejects.toMatchObject({statusCode:409});
  expect(lineService.createBillOfLading).not.toHaveBeenCalled();
});
test('already issued B/L cannot be issued again',async()=>{
  repo.listBls.mockResolvedValue([{blNumber:'BL-TEST-001',status:'ISSUED'}]);await expect(issue()).rejects.toMatchObject({statusCode:409});
});
test('export voyage must load at this terminal',async()=>{
  lineService.getVoyages.mockResolvedValue([{voyageNumber:'TEST-001',pol:'JPTYO',pod:'VNDAD'}]);await expect(issue()).rejects.toMatchObject({statusCode:400});
});
test('attaching an export document must preserve an existing physical yard stay and position',async()=>{
  physical='in_yard';currentPosition=true;
  await issue();
  expect({physical,currentPosition}).toEqual({physical:'in_yard',currentPosition:true});
});
test('missing real VGM and seal must not silently become 24000 kg and a generated seal',async()=>{
  manifest.bills[0].containers[0].grossWeightKg=0;manifest.bills[0].containers[0].sealNumber='';
  await expect(issue()).resolves.toMatchObject({undeclaredContainers:['CSQU3054383']});
  expect(sequelize.query.mock.calls.some(([sql])=>sql.startsWith('INSERT INTO export_booking_containers'))).toBe(false);
});

test.each([0, -1, Infinity, NaN])('invalid weight %s leaves the container unavailable for ePort',async weight=>{
  manifest.bills[0].containers[0].grossWeightKg=weight;
  await expect(issue()).resolves.toMatchObject({undeclaredContainers:['CSQU3054383']});
  expect(sequelize.query.mock.calls.some(([sql])=>sql.startsWith('INSERT INTO export_booking_containers'))).toBe(false);
});

test('missing seal alone cannot create an eligible export source container',async()=>{
  manifest.bills[0].containers[0].sealNumber='  ';
  await expect(issue()).resolves.toMatchObject({undeclaredContainers:['CSQU3054383']});
  expect(sequelize.query.mock.calls.some(([sql])=>sql.startsWith('INSERT INTO export_booking_containers'))).toBe(false);
});
