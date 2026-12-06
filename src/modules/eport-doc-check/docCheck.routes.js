'use strict';

const { Router } = require('express');
const { authenticate } = require('../../middleware/auth.middleware');
const svc = require('./docCheck.service');

const router = Router();

function requireStaff(req, res, next) {
  if (!svc.isStaffUser(req.user)) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền truy cập hàng đợi duyệt chứng từ.' });
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!svc.isSupervisorUser(req.user)) {
    return res.status(403).json({ success: false, message: 'Chỉ quản trị viên / cấp giám sát mới có quyền cấu hình.' });
  }
  return next();
}

function handleErr(res, err) {
  const code = err.statusCode || 500;
  return res.status(code).json({
    success: false,
    code: err.code || undefined,
    message: err.message || 'Lỗi xử lý kiểm tra chứng từ ePort.',
    handledBy: err.handledBy,
    handledAt: err.handledAt,
  });
}

// ============================================================================
// CUSTOMER ePORT ENDPOINTS (Chiều Nhập & Chiều Xuất)
// ============================================================================

// GET /api/eport/services/:serviceType/required-documents?dg=true
router.get('/eport/services/:serviceType/required-documents', authenticate, async (req, res) => {
  try {
    const dg = String(req.query.dg || '').toLowerCase() === 'true';
    const data = await svc.getRequiredDocuments(req.params.serviceType, { dg });
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// POST /api/eport/orders (Tạo hoặc lấy hồ sơ kiểm tra chứng từ gắn với đơn ePort)
router.post('/eport/orders', authenticate, async (req, res) => {
  try {
    const data = await svc.createOrGetOrder(req.body || {}, req.user);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// POST /api/eport/orders/:id/documents (Tải chứng từ — hỗ trợ JSON base64 hoặc metadata)
router.post('/eport/orders/:id/documents', authenticate, async (req, res) => {
  try {
    const data = await svc.uploadOrderDocument(req.params.id, req.body || {}, req.user);
    return res.status(201).json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// DELETE /api/eport/orders/:id/documents/:docId (Gỡ bản hiện hành -> đặt isCurrent=false)
router.delete('/eport/orders/:id/documents/:docId', authenticate, async (req, res) => {
  try {
    const data = await svc.removeOrderDocument(req.params.id, req.params.docId, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// GET /api/eport/orders/:id/documents/:docId/file (Truy cập file có kiểm tra quyền — không public)
router.get('/eport/orders/:id/documents/:docId/file', authenticate, async (req, res) => {
  try {
    const file = await svc.getProtectedDocumentFile(req.params.id, req.params.docId, req.user);
    return res.json({ success: true, data: file });
  } catch (err) {
    return handleErr(res, err);
  }
});

// POST /api/eport/orders/:id/submit-documents (Gửi AI kiểm tra — trả ngay DOC_CHECKING)
router.post('/eport/orders/:id/submit-documents', authenticate, async (req, res) => {
  try {
    const sync = String(req.query.sync || req.body?.sync || '').toLowerCase() === 'true';
    const data = await svc.submitDocumentsForCheck(req.params.id, req.user, {
      trigger: 'UPLOAD',
      sync,
    });
    return res.status(202).json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// GET /api/eport/orders/:id/document-check (Kết quả kiểm tra mới nhất — đã lọc chi tiết mức D cho khách)
router.get('/eport/orders/:id/document-check', authenticate, async (req, res) => {
  try {
    const data = await svc.getLatestDocumentCheck(req.params.id, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// POST /api/eport/orders/:id/assert-payment-ready (Chặn thanh toán ở backend nếu chưa DOC_VALID)
router.post('/eport/orders/:id/assert-payment-ready', authenticate, async (req, res) => {
  try {
    const data = await svc.assertOrderDocsValidForPayment(req.params.id, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// POST /api/eport/orders/:id/recheck (Kích hoạt tự kiểm tra lại khi e-D/O gia hạn / thông quan)
router.post('/eport/orders/:id/recheck', authenticate, async (req, res) => {
  try {
    await svc.getLatestDocumentCheck(req.params.id, req.user); // kiểm tra quyền
    const data = await svc.triggerAutoRecheckForOrder(req.params.id);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// ============================================================================
// STAFF REVIEW QUEUE ENDPOINTS
// ============================================================================

router.get('/staff/document-reviews', authenticate, requireStaff, async (req, res) => {
  try {
    const data = await svc.listStaffReviewQueue({
      status: req.query.status,
      fraud: req.query.fraud,
      serviceType: req.query.serviceType,
    });
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.post('/staff/document-reviews/:orderId/claim', authenticate, requireStaff, async (req, res) => {
  try {
    const data = await svc.claimOrderForReview(req.params.orderId, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.post('/staff/document-reviews/:orderId/decision', authenticate, requireStaff, async (req, res) => {
  try {
    const data = await svc.submitStaffDecision(req.params.orderId, req.body || {}, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

// ============================================================================
// ADMIN CONFIG & KPI ENDPOINTS
// ============================================================================

router.get('/admin/doc-requirements', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.listAllDocRequirements();
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.put('/admin/doc-requirements/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.updateDocRequirement(req.params.id, req.body || {}, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.get('/admin/doc-rules', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.getActiveRuleConfig();
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.put('/admin/doc-rules', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.updateDocRuleConfig(req.body || {}, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.get('/admin/doc-error-catalog', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.listErrorCatalog();
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.put('/admin/doc-error-catalog/:code', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.updateErrorCatalogItem(req.params.code, req.body || {}, req.user);
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

router.get('/admin/doc-check-stats', authenticate, requireAdmin, async (req, res) => {
  try {
    const data = await svc.getDocCheckStats({ from: req.query.from, to: req.query.to });
    return res.json({ success: true, data });
  } catch (err) {
    return handleErr(res, err);
  }
});

module.exports = router;
