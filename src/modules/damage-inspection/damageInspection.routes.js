'use strict';

/**
 * REST API cho chức năng AI kiểm tra hư hỏng container tại cổng (Mục 8).
 * Phân quyền chặt (RBAC):
 * - GATE_CHECKER (Gate Officer / Dispatcher / Yard Operator / Admin)
 * - SHIPPING_LINE (chỉ xem & quyết định container thuộc hãng tàu mình)
 * - DRIVER / TRUCKING (chỉ xem & phản đối/xác nhận lượt của mình)
 * - ADMIN (xem/sửa SeverityRuleConfig)
 */

const { Router } = require('express');
const { authenticate } = require('../../middlewares/authenticate');
const svc = require('./damageInspection.service');

const router = Router();
router.use(authenticate);

function handleError(res, next, err) {
  if (err && err.statusCode) {
    return res.status(err.statusCode).json({ success: false, message: err.message });
  }
  return next(err);
}

// 1. POST /api/gate/scans — Nhận dữ liệu quét 6 mặt container tại cổng (idempotent theo gateTransactionId)
router.post('/gate/scans', async (req, res, next) => {
  try {
    if (!svc.isGateOrStaffRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ nhân viên cổng / vận hành mới được gửi lượt quét.' });
    }
    const data = await svc.processGateScan(req.body || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 2. GET /api/gate/lanes/:laneId/current — Trạng thái làn + kết quả AI hiện tại
router.get('/gate/lanes/:laneId/current', async (req, res, next) => {
  try {
    if (!svc.isGateOrStaffRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Không có quyền xem trạng thái làn cổng.' });
    }
    const data = await svc.getLaneCurrentStatus(req.params.laneId);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 3. GET /api/damage-reports/kpi — Thống kê KPI AI kiểm tra hư hỏng
router.get('/damage-reports/kpi', async (req, res, next) => {
  try {
    if (!svc.isGateOrStaffRole(req.user?.role) && !svc.isShippingLineRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Không có quyền xem KPI giám định hư hỏng.' });
    }
    const data = await svc.getDamageKpis();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 4. GET /api/damage-reports/open-containers — Danh sách container có phiếu hư hỏng mở (đánh dấu Yard Map)
router.get('/damage-reports/open-containers', async (_req, res, next) => {
  try {
    const data = await svc.getOpenDamagedContainers();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 5. GET /api/damage-reports/images/:imageId — Phục vụ ảnh quét có kiểm tra quyền (không lộ URL công khai)
router.get('/damage-reports/images/:imageId', async (req, res, next) => {
  try {
    const imageUrl = await svc.getProtectedScanImage(req.params.imageId, req.user);
    return res.status(200).json({ success: true, data: { imageUrl } });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 6. GET /api/damage-reports — Danh sách phiếu (RBAC chặt theo role)
router.get('/damage-reports', async (req, res, next) => {
  try {
    const data = await svc.listDamageReports(req.query || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 7. GET /api/damage-reports/:id — Chi tiết phiếu + ảnh + vết + lịch sử
router.get('/damage-reports/:id', async (req, res, next) => {
  try {
    const data = await svc.getDamageReportDetail(req.params.id, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 8. POST /api/damage-reports/:id/verify — Giám sát cổng xác nhận / hạ mức / nâng mức
router.post('/damage-reports/:id/verify', async (req, res, next) => {
  try {
    if (!svc.isGateOrStaffRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ giám sát cổng mới được xác minh phiếu hư hỏng.' });
    }
    const data = await svc.verifyDamageReport(req.params.id, req.body || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 9. POST /api/damage-reports/:id/findings — Thêm vết thủ công (source = MANUAL)
router.post('/damage-reports/:id/findings', async (req, res, next) => {
  try {
    if (!svc.isGateOrStaffRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ nhân viên giám định / cổng mới được thêm vết thủ công.' });
    }
    const data = await svc.addManualFinding(req.params.id, req.body || {}, req.user);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 10. POST /api/damage-reports/:id/disposition — Hãng tàu quyết định xử lý
router.post('/damage-reports/:id/disposition', async (req, res, next) => {
  try {
    if (!svc.isShippingLineRole(req.user?.role) && !svc.isAdminRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ hãng tàu (hoặc Admin) mới được quyết định xử lý.' });
    }
    const data = await svc.applyShippingLineDisposition(req.params.id, req.body || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 11. POST /api/damage-reports/:id/dispute — Tài xế / Nhà xe phản đối kết quả
router.post('/damage-reports/:id/dispute', async (req, res, next) => {
  try {
    if (!svc.isDriverOrCarrierRole(req.user?.role) && !svc.isAdminRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ tài xế hoặc doanh nghiệp vận tải mới được gửi phản đối.' });
    }
    const data = await svc.disputeDamageReport(req.params.id, req.body || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 12. POST /api/damage-reports/:id/driver-ack — Tài xế xác nhận đã xem + ký EIR
router.post('/damage-reports/:id/driver-ack', async (req, res, next) => {
  try {
    const data = await svc.recordDriverAck(req.params.id, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 13. GET /api/containers/:containerNo/damage-history — Lịch sử quét/hư hỏng của container
router.get('/containers/:containerNo/damage-history', async (req, res, next) => {
  try {
    const data = await svc.getContainerDamageHistory(req.params.containerNo, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

// 14. GET & PUT /api/admin/severity-rules — Admin xem/sửa ngưỡng theo hãng tàu + lịch sử
router.get('/admin/severity-rules', async (req, res, next) => {
  try {
    if (!svc.isAdminRole(req.user?.role) && !svc.isGateOrStaffRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Không có quyền xem cấu hình ngưỡng hư hỏng.' });
    }
    const data = await svc.getSeverityRules();
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

router.put('/admin/severity-rules', async (req, res, next) => {
  try {
    if (!svc.isAdminRole(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Chỉ Administrator mới được sửa cấu hình ngưỡng hư hỏng.' });
    }
    const data = await svc.upsertSeverityRule(req.body || {}, req.user);
    return res.status(200).json({ success: true, data });
  } catch (err) {
    return handleError(res, next, err);
  }
});

module.exports = router;
