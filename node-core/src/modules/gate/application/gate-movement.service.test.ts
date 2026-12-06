jest.mock('../../../infrastructure/database/db',()=>({getClient:jest.fn()}));
jest.mock('../../../infrastructure/clients/rabbitmq',()=>({RabbitMQClient:{getInstance:()=>({publish:jest.fn().mockResolvedValue(undefined)})}}));
jest.mock('../../../shared/utils/logger',()=>({logger:{warn:jest.fn()}}));
import { getClient } from '../../../infrastructure/database/db';
import { GateMovementService } from './gate-movement.service';

// The connection factory is mocked before importing the service. No database is opened.
describe('Combined booking physical exit',()=>{
  const bookingId='11111111-1111-4111-8111-111111111111',gateId='22222222-2222-4222-8222-222222222222';
  let counts:{total:number;pickups:number;active:number},previous:boolean,status:string,yardPending:number;
  const query=jest.fn(),release=jest.fn();
  const ran=(text:string)=>query.mock.calls.some(([sql])=>typeof sql==='string'&&sql.includes(text));
  beforeEach(()=>{
    query.mockReset();release.mockReset();
    counts={total:2,pickups:1,active:1};previous=false;status='checked_in';yardPending=0;
    (getClient as jest.Mock).mockResolvedValue({query,release});
    query.mockImplementation(async(sql:string)=>{
      if(sql.includes('FOR UPDATE'))return {rows:[{id:bookingId,status,booking_type:'dropoff',driver_id:'driver'}]};
      if(sql.includes("gate_type='gate_out'"))return {rows:previous?[{id:'existing-passage'}]:[]};
      if(sql.includes('FROM gates'))return {rows:[{id:gateId}]};
      if(sql.includes("gate_type='gate_in'"))return {rows:[{id:'entry'}]};
      if(sql.includes('count(*)::int AS total'))return {rows:[counts]};
      if(sql.includes('FROM yard_tasks'))return {rows:[{pending:yardPending}]};
      if(sql.includes('INSERT INTO gate_transactions'))return {rows:[{id:'new-passage'}]};
      if(sql.includes('RETURNING p.slot_id')||sql.includes('RETURNING r.slot_id'))return {rows:[{slot_id:'outgoing-slot'}]};
      return {rows:[]};
    });
  });
  it('completes the booking automatically when the vehicle leaves, without a driver confirmation',async()=>{
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).resolves.toEqual({id:'new-passage'});
    expect(ran('INSERT INTO container_confirmation_audits')).toBe(true);
    expect(ran("UPDATE bookings SET status='completed'")).toBe(true);
    expect(query).toHaveBeenCalledWith('COMMIT');
  });
  it('refuses to let the vehicle leave while the yard still has open work for the booking',async()=>{
    yardPending=1;
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).rejects.toThrow();
    expect(ran('INSERT INTO gate_transactions')).toBe(false);
    expect(query).toHaveBeenCalledWith('ROLLBACK');expect(release).toHaveBeenCalled();
  });
  it('refuses a booking that is not in delivery',async()=>{
    status='approved';
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).rejects.toThrow();
    expect(ran('INSERT INTO gate_transactions')).toBe(false);
  });
  it('requires only the outgoing stay to be active, regardless of parent Dropoff direction',async()=>{
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).resolves.toEqual({id:'new-passage'});
    expect(ran('UPDATE container_positions')).toBe(true);
    expect(query).toHaveBeenCalledWith('COMMIT');
  });
  it('refuses an outgoing stay that has already closed',async()=>{
    counts.active=0;
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).rejects.toThrow();
    expect(ran('INSERT INTO gate_transactions')).toBe(false);
  });
  it('reuses an existing physical exit without issuing another passage',async()=>{
    previous=true;
    await expect(new GateMovementService().completeOut('actor',{bookingId,gateId})).resolves.toEqual({id:'existing-passage'});
    expect(ran('INSERT INTO gate_transactions')).toBe(false);
  });
  it('does not release incoming yard positions for a single Dropoff',async()=>{
    counts={total:1,pickups:0,active:0};
    await new GateMovementService().completeOut('actor',{bookingId,gateId});
    expect(ran('UPDATE container_positions')).toBe(false);
  });
});
