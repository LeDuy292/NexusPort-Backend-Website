import { Router, Request, Response, NextFunction } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { z } from 'zod';
import { query } from '../../infrastructure/database/db';
import { ForbiddenError, UnauthorizedError, ValidationError } from '../../shared/errors/app-error';
import { sendSuccess } from '../../shared/utils/response';
import { TerminalOperationsService } from './terminal.service';
const actionSchema = z.object({ requestId: z.string().uuid(), callKey: z.string().min(1).max(250), expectedVersion: z.number().int().min(0),
  action: z.enum(['arrive','load','depart','receive']), containerIds: z.array(z.string().uuid()).max(500).default([]), reason: z.string().trim().max(1000).default(''),
  departureAcknowledgement: z.object({ total:z.number().int().min(0),loaded:z.number().int().min(0),unloaded:z.number().int().min(0),noArrival:z.number().int().min(0),retained:z.number().int().min(0) }).strict().optional() }).strict();
type StaffRequest = Request & { terminalActor?: string };
export function createTerminalOperationsRouter(service = new TerminalOperationsService()) {
  const router = Router();
  router.use(async (req: StaffRequest, _res: Response, next: NextFunction) => {
    try {
      const token = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!token || !process.env.JWT_SECRET) throw new UnauthorizedError('Vui lòng đăng nhập.');
      let claims: JwtPayload;
      try { claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }) as JwtPayload; }
      catch { throw new UnauthorizedError('Phiên đăng nhập không hợp lệ.'); }
      const id = z.string().uuid().safeParse(claims.sub || claims.id);
      if (!id.success) throw new UnauthorizedError();
      const user = (await query('SELECT id,role FROM users WHERE id=$1 AND is_active=true', [id.data])).rows[0];
      if (!user) throw new UnauthorizedError();
      if (!['Dispatcher','Administrator','Admin'].includes(user.role)) throw new ForbiddenError('Chỉ điều độ viên và quản trị được khai thác tàu.');
      req.terminalActor = user.id; next();
    } catch (error) { next(error); }
  });
  router.get('/overview', async (req, res, next) => {
    try {
      const date = String(req.query.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw new ValidationError('Ngày không hợp lệ.');
      sendSuccess(res, await service.getOverview(date));
    } catch (error) { next(error); }
  });
  router.get('/calls/:key', async (req, res, next) => {
    try { sendSuccess(res, await service.getCall(req.params.key)); } catch (error) { next(error); }
  });
  router.post('/actions', async (req: StaffRequest, res, next) => {
    try {
      const parsed = actionSchema.safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Nội dung xác nhận không hợp lệ.');
      if (['arrive','depart'].includes(parsed.data.action) && parsed.data.containerIds.length) throw new ValidationError('Xác nhận tàu không nhận danh sách container.');
      sendSuccess(res, await service.act(parsed.data, req.terminalActor!));
    } catch (error) { next(error); }
  });
  return router;
}
