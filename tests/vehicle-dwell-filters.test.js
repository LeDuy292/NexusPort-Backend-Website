jest.mock('../src/config/database',()=>({sequelize:{query:jest.fn()}}));
const {sequelize}=require('../src/config/database');
const {list}=require('../src/modules/booking-dispatch/vehicle-dwell');
beforeEach(()=>jest.clearAllMocks());
test.each([{sort:'price_desc; DROP TABLE bookings'}, {carrierId:'invalid'}, {page:'0'}, {sort:['newest']}, {carrierId:['all']}, {paymentStatus:'invalid'}, {paymentStatus:['PAID']}])('rejects invalid filter before querying: %j',async filters=>{
 await expect(list({view:'fees',...filters})).rejects.toMatchObject({statusCode:422});
 expect(sequelize.query).not.toHaveBeenCalled();
});
test.each(['PAID','UNPAID','REVIEW','WAIVED'])('payment filter %s uses settlement record and runs before pagination',async paymentStatus=>{
 sequelize.query.mockResolvedValue([]);
 await list({view:'fees',paymentStatus});
 const [sql,options]=sequelize.query.mock.calls[1];
 expect(sql).toContain('LEFT JOIN carrier_dwell_payments p');
 expect(sql).toContain("WHEN p.status='PAID' THEN 'PAID'");
 expect(sql).toContain("WHEN d.revision=0 THEN 'REVIEW' ELSE 'UNPAID'");
 expect(sql).toContain("WHEN d.adjusted_fee_vnd=0 THEN 'WAIVED'");
 expect(sql.indexOf(')=:paymentStatus')).toBeLessThan(sql.indexOf('LIMIT :limit'));
 expect(options.replacements.paymentStatus).toBe(paymentStatus);
});
test('company filter is applied before pagination and company options stay global to the view',async()=>{
 sequelize.query.mockResolvedValueOnce([{id:'company',name:'Company'}]).mockResolvedValueOnce(Array.from({length:11},(_,id)=>({id})));
 const id='11111111-1111-1111-1111-111111111111';
 const result=await list({view:'fees',carrierId:id,page:'2',sort:'newest'});
 const [sql,options]=sequelize.query.mock.calls[1];
 expect(sql.indexOf('b.carrier_id=:carrierId')).toBeLessThan(sql.indexOf('LIMIT :limit'));
 expect(options.replacements).toMatchObject({carrierId:id,offset:10,limit:11});
 expect(result.visits).toHaveLength(10);expect(result.hasNext).toBe(true);expect(result.companies).toHaveLength(1);
 expect(sequelize.query.mock.calls[0][0]).not.toContain('b.carrier_id=:carrierId');
});
test.each([['price_asc','COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd) ASC'],['price_desc','COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd) DESC'],['company','lower(c.company_name) ASC'],['newest','d.exited_at DESC']])('sorts %s across all pages with deterministic tie-breaker',async(sort,order)=>{
 sequelize.query.mockResolvedValue([]);await list({view:'fees',sort});
 const sql=sequelize.query.mock.calls[1][0];expect(sql).toContain(`ORDER BY ${order}`);expect(sql).toContain(', d.gate_in_id LIMIT');
});
