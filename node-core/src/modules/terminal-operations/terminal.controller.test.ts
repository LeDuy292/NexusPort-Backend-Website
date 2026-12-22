import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { createTerminalOperationsRouter } from './terminal.controller';
import { TerminalOperationsService } from './terminal.service';
import { query } from '../../infrastructure/database/db';
import { errorHandler } from '../../api/middleware/error.middleware';
import request from 'supertest';
jest.mock('../../infrastructure/database/db',()=>({query:jest.fn(),getClient:jest.fn()}));
jest.mock('../../shared/utils/logger',()=>({logger:{error:jest.fn(),warn:jest.fn(),info:jest.fn(),debug:jest.fn()}}));
describe('Terminal staff API boundary',()=>{
  const id=randomUUID(); const secret='terminal-controller-unit-tests-only';
  const service={getOverview:jest.fn().mockResolvedValue({}),getCall:jest.fn().mockResolvedValue({}),act:jest.fn().mockResolvedValue({})};
  const app=express(); app.use(express.json());app.use('/terminal',createTerminalOperationsRouter(service as unknown as TerminalOperationsService));app.use(errorHandler);
  let originalSecret:string|undefined;
  beforeAll(()=>{originalSecret=process.env.JWT_SECRET;process.env.JWT_SECRET=secret});
  afterAll(()=>{if(originalSecret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=originalSecret});
  beforeEach(()=>{jest.clearAllMocks();(query as jest.Mock).mockResolvedValue({rows:[{id,role:'Dispatcher'}]})});
  const token=()=>jwt.sign({sub:id,role:'Dispatcher'},secret);
  it('rejects unauthenticated requests',async()=>{ expect((await request(app).get('/terminal/overview?date=2026-12-11')).status).toBe(401);expect(service.getOverview).not.toHaveBeenCalled() });
  it('uses active DB role rather than trusting the token role',async()=>{
    (query as jest.Mock).mockResolvedValue({rows:[{id,role:'Transport Company'}]});
    expect((await request(app).get('/terminal/overview?date=2026-12-11').auth(token(),{type:'bearer'})).status).toBe(403);
    expect(service.getOverview).not.toHaveBeenCalled();
  });
  it('rejects impossible dates',async()=>{expect((await request(app).get('/terminal/overview?date=2026-02-30').auth(token(),{type:'bearer'})).status).toBe(422)});
  it('passes validated date to the service',async()=>{expect((await request(app).get('/terminal/overview?date=2026-12-11').auth(token(),{type:'bearer'})).status).toBe(200);expect(service.getOverview).toHaveBeenCalledWith('2026-12-11')});
  it('rejects malformed actions without calling the mutation',async()=>{
    expect((await request(app).post('/terminal/actions').auth(token(),{type:'bearer'}).send({action:'load',containerIds:['wrong']})).status).toBe(422);expect(service.act).not.toHaveBeenCalled();
  });
  it('cannot combine a vessel departure with an implicit container selection',async()=>{
    expect((await request(app).post('/terminal/actions').auth(token(),{type:'bearer'}).send({requestId:randomUUID(),callKey:'test',expectedVersion:0,action:'depart',containerIds:[randomUUID()]})).status).toBe(422);
  });
  it('accepts intake reconciliation only with the authenticated staff actor',async()=>{
    const body={requestId:randomUUID(),callKey:'export:test',expectedVersion:1,action:'receive',containerIds:[randomUUID()],reason:''};
    expect((await request(app).post('/terminal/actions').auth(token(),{type:'bearer'}).send(body)).status).toBe(200);
    expect(service.act).toHaveBeenCalledWith(body,id);
  });
  it('binds the actor to the authenticated account and rejects actor overrides',async()=>{
    const body={requestId:randomUUID(),callKey:'test',expectedVersion:0,action:'arrive'};
    expect((await request(app).post('/terminal/actions').auth(token(),{type:'bearer'}).send({...body,actorId:randomUUID()})).status).toBe(422);
    expect((await request(app).post('/terminal/actions').auth(token(),{type:'bearer'}).send(body)).status).toBe(200);
    expect(service.act).toHaveBeenCalledWith({...body,containerIds:[],reason:''},id);
  });
});
