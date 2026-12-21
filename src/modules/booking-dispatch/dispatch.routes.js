'use strict';
const { Router } = require('express');
const { authenticate } = require('../../middlewares/authenticate');
const { authorize } = require('../../middlewares/authorize');
const service = require('./dispatch.service');
const board = require('./dispatch-board');
const history = require('./dispatch-history');
const vehicleDwell = require('./vehicle-dwell');
const admission = require('./yard-admission');
const { emitToDispatchers } = require('../../config/socket');
const { pumpDispatchEvents } = require('./dispatch.realtime');
const router = Router();
const boardReader = authorize('Dispatcher', 'Administrator', 'Transport Company', 'Carrier Staff');
const canSeeYardTrips = req => ['Dispatcher', 'Administrator'].includes(req.user.role);
const handler = fn => async (req,res,next) => {
  try { res.json({ success: true, data: await fn(req) }); }
  catch(error) { if(error.statusCode) res.status(error.statusCode).json({success:false,message:error.message}); else next(error); }
};
router.use(authenticate);
router.get('/history', authorize('Dispatcher', 'Administrator'), handler(req => history.getHistory({ days: req.query.days })));
router.get('/board', boardReader, handler(req => board.getBoard(req.query.date, req.query, canSeeYardTrips(req))));
router.get('/board/booking', boardReader, handler(req => board.getBoardBooking(req.query, canSeeYardTrips(req))));
router.put('/automatic-admission', authorize('Dispatcher', 'Administrator'), handler(async req => {
  const settings = await admission.setAutomatic(req.body?.automatic, req.user.id);
  emitToDispatchers('yard:admission_updated', settings);
  if (settings.automatic) void pumpDispatchEvents();
  return settings;
}));
router.get('/vehicle-dwell', authorize('Dispatcher', 'Administrator'), handler(req => vehicleDwell.list(req.query)));
router.post('/vehicle-dwell/:id/review', authorize('Dispatcher', 'Administrator'),
  handler(req => vehicleDwell.review(req.params.id, req.user.id, req.body)));
router.post('/:id/:action', authorize('Driver','Dispatcher','Administrator'), handler(async req => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    throw Object.assign(new Error('Mã booking không hợp lệ.'), {statusCode:422});
  }
  const allowed = req.user.role==='Driver' ? ['arrive','ready','not-ready','acknowledge'] : ['call','delay','release'];
  if (!allowed.includes(req.params.action)) throw Object.assign(new Error('Thao tác không được phép.'), {statusCode:403});
  let booking;
  try {
    booking = await service.act(req.user.id,req.user.role,req.params.id,req.params.action,req.body);
  } catch (error) {
    if (req.params.action === 'call' && error.statusCode === 409 && Number.isInteger(req.body?.expectedVersion)) {
      await admission.recordBlock(req.params.id, req.body.expectedVersion, error.message)
        .catch(failure => console.error('[Booking admission diagnostic]', failure.message));
    }
    throw error;
  }
  void pumpDispatchEvents();
  return { booking };
}));
module.exports = router;
