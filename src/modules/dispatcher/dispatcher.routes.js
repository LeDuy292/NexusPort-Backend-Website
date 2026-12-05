'use strict';

const { Router } = require('express');
const { authenticate } = require('../../middlewares/authenticate');
const { authorize } = require('../../middlewares/authorize');
const service = require('./dispatcher.service');
const yardIncidents = require('../yard/yard-incidents');

const router = Router();

router.use(authenticate, authorize('Dispatcher', 'Administrator'));
router.get('/overview', async (req, res, next) => {
  try { res.json({ success: true, data: await service.getOverview() }); } catch (error) { next(error); }
});

router.get('/cameras', async (_req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data: await service.getCameraMonitoring() });
  } catch (error) { next(error); }
});

router.post('/cameras/incidents', async (req, res, next) => {
  try {
    const actor = {
      id: req.user?.id,
      role: req.user?.role,
      username: req.authenticatedAccount?.username || req.user?.username,
      full_name: req.authenticatedAccount?.full_name,
    };
    const report = await yardIncidents.createReport(actor, req.body || {});
    res.status(201).json({ success: true, data: report });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
    return next(error);
  }
});

module.exports = router;
