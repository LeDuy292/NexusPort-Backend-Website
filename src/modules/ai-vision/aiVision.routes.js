'use strict';

const { Router } = require('express');
const { authenticate } = require('../../middlewares/authenticate');
const aiVisionService = require('./aiVision.service');

const router = Router();
router.use(authenticate);

/**
 * POST /api/ai/extract-document
 * AI IDP trích xuất thông tin chứng từ ePort (B/L, eDO, Booking Note, Tờ khai Hải quan, Cà vẹt, GPLX/CCCD).
 */
router.post('/extract-document', async (req, res, next) => {
  try {
    const { imageBase64, fileBase64, docType } = req.body || {};
    const result = await aiVisionService.extractDocument({ imageBase64: imageBase64 || fileBase64, docType });
    return res.status(200).json({
      success: true,
      message: 'Trích xuất chứng từ bằng AI hoàn tất.',
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
});

/**
 * POST /api/ai/inspect-container-condition
 * AI giám định vỏ container, đọc mã ISO 6346 & kiểm tra niêm phong Seal hỗ trợ lập phiếu EIR.
 */
router.post('/inspect-container-condition', async (req, res, next) => {
  try {
    const { imageBase64, expectedContainerNo, expectedSealNo } = req.body || {};
    const result = await aiVisionService.inspectContainerCondition({
      imageBase64,
      expectedContainerNo,
      expectedSealNo,
    });
    return res.status(200).json({
      success: true,
      message: 'Giám định ảnh vỏ container bằng AI hoàn tất.',
      data: result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
});

module.exports = router;
