'use strict';

/**
 * Pure Rule Engine kiểm tra chứng từ ePort (6 lớp theo đúng thứ tự)
 * - Lớp 1 (Chất lượng file) & Lớp 2 (Đúng loại chứng từ): trượt thì dừng chứng từ đó.
 * - Lớp 3 → 6: chạy hết và gom toàn bộ lỗi để khách khắc phục trong một lần.
 * - Không gọi DB/IO trong file này để dễ unit test 100%.
 */

const {
  ServiceType,
  DocumentType,
  DocErrorLevel,
  LEVEL_RANK,
  OrderDocStatus,
  ALLOWED_DOC_TRANSITIONS,
  DEFAULT_DOC_RULE_CONFIG,
  CRITICAL_FIELDS,
  DOCUMENT_TYPE_LABELS,
  ALLOWED_MIME_TYPES,
  DEFAULT_REQUIREMENTS_BY_SERVICE,
} = require('./docCheck.constants');

const ISO_CHAR_VALUES = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
  K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
  U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

function validateIso6346(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{4}\d{7}$/.test(clean)) {
    return { valid: false, code: clean, expectedCheckDigit: null, actualCheckDigit: null };
  }
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = clean[i];
    const val = ch >= '0' && ch <= '9' ? parseInt(ch, 10) : ISO_CHAR_VALUES[ch];
    if (val === undefined) {
      return { valid: false, code: clean, expectedCheckDigit: null, actualCheckDigit: null };
    }
    sum += val * (1 << i);
  }
  const expected = sum % 11 === 10 ? 0 : sum % 11;
  const actual = parseInt(clean[10], 10);
  return {
    valid: expected === actual,
    code: clean,
    expectedCheckDigit: expected,
    actualCheckDigit: actual,
  };
}

function normalizeText(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCode(val) {
  return String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Khoảng cách Levenshtein đơn giản để phát hiện lỗi chính tả nhỏ (mức B_MINOR)
function levenshtein(a, b) {
  const s = normalizeText(a);
  const t = normalizeText(b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const curr = [i];
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j += 1) prev[j] = curr[j];
  }
  return prev[t.length];
}

function isMinorTypo(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb || na === nb) return false;
  const maxLen = Math.max(na.length, nb.length);
  const dist = levenshtein(na, nb);
  // Sai lệch nhỏ: tối đa 2 ký tự hoặc <= 15% độ dài chuỗi (trên chuỗi >= 5 ký tự)
  return maxLen >= 5 && dist > 0 && (dist <= 2 || dist / maxLen <= 0.15);
}

function getFieldValue(fields, key) {
  if (!fields || typeof fields !== 'object') return null;
  const entry = fields[key];
  if (entry === undefined || entry === null) return null;
  if (typeof entry === 'object' && 'value' in entry) return entry.value;
  return entry;
}

function getFieldConfidence(fields, key) {
  if (!fields || typeof fields !== 'object') return 1;
  const entry = fields[key];
  if (entry && typeof entry === 'object' && typeof entry.confidence === 'number') {
    return entry.confidence;
  }
  return 1;
}

function parseDateValue(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function assertValidDocTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_DOC_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    const err = new Error(
      `Không thể chuyển trạng thái hồ sơ chứng từ từ ${fromStatus} sang ${toStatus}.`
    );
    err.statusCode = 409;
    err.code = 'INVALID_DOC_STATE_TRANSITION';
    throw err;
  }
}

function computeNextOrderStatus({ overallLevel, requiresManualReview }) {
  if (overallLevel === DocErrorLevel.D_SUSPECTED_FRAUD) {
    return { status: OrderDocStatus.PENDING_REVIEW, fraudSuspected: true };
  }
  if (overallLevel === DocErrorLevel.C_INVALID) {
    return { status: OrderDocStatus.DOC_INVALID, fraudSuspected: false };
  }
  if (overallLevel === DocErrorLevel.B_MINOR || requiresManualReview) {
    return { status: OrderDocStatus.PENDING_REVIEW, fraudSuspected: false };
  }
  if (overallLevel === DocErrorLevel.A_TECHNICAL) {
    return { status: OrderDocStatus.DRAFT, fraudSuspected: false };
  }
  return { status: OrderDocStatus.DOC_VALID, fraudSuspected: false };
}

/**
 * Lọc kết quả trả về cho KHÁCH HÀNG:
 * - Tuyệt đối không lộ chi tiết/lý do mức D (nghi giả mạo).
 * - Thay bằng thông báo trung lập: "Chứng từ đang được xác minh".
 */
function filterCheckResultForCustomer(result, slaMinutes = 10) {
  const hasFraud =
    result.overallLevel === DocErrorLevel.D_SUSPECTED_FRAUD ||
    (result.errors || []).some((e) => e.level === DocErrorLevel.D_SUSPECTED_FRAUD);

  if (hasFraud) {
    const nonFraudErrors = (result.errors || []).filter(
      (e) => e.level !== DocErrorLevel.D_SUSPECTED_FRAUD
    );
    return {
      ...result,
      overallLevel: DocErrorLevel.NONE,
      fraudSuspected: undefined,
      customerNotice: `Chứng từ đang được xác minh, cảng sẽ phản hồi trong ${slaMinutes} phút.`,
      errors: [
        ...nonFraudErrors.map((e) => ({
          code: e.code,
          level: e.level,
          orderDocumentId: e.orderDocumentId || null,
          documentType: e.documentType || null,
          field: e.field || null,
          expectedValue: e.expectedValue || null,
          actualValue: e.actualValue || null,
          responsibleParty: e.responsibleParty || null,
          message: e.messageForCustomer,
        })),
        {
          code: 'DOC-VERIFYING',
          level: 'VERIFYING',
          orderDocumentId: null,
          documentType: null,
          field: null,
          expectedValue: null,
          actualValue: null,
          responsibleParty: 'Cảng NexusPort',
          message: `Chứng từ đang được xác minh, cảng sẽ phản hồi trong ${slaMinutes} phút.`,
        },
      ],
    };
  }

  return {
    ...result,
    fraudSuspected: undefined,
    errors: (result.errors || []).map((e) => ({
      code: e.code,
      level: e.level,
      orderDocumentId: e.orderDocumentId || null,
      documentType: e.documentType || null,
      field: e.field || null,
      expectedValue: e.expectedValue || null,
      actualValue: e.actualValue || null,
      responsibleParty: e.responsibleParty || null,
      message: e.messageForCustomer,
    })),
  };
}

/**
 * Hàm thuần đánh giá toàn bộ chứng từ của 1 đơn ePort (6 lớp theo thứ tự).
 *
 * @param {Object} order - { id, serviceType, containerNos[], shippingLineCode, isoType, isDangerousGoods, customerName, consigneeName, plannedAt }
 * @param {Array} documents - [{ id, documentType, fileName, mimeType, fileSizeBytes, isCurrent }]
 * @param {Object} extractedFields - map { [docId]: { qualityOk, qualityIssue, detectedType, typeConfidence, fields, qrPayloads, signatureDetected, stampDetected } }
 * @param {Object} lookups - {
 *   edo?: { found, expired, cancelled, hold, holdReason, usedByOrderCode, data: { doNumber, blNumber, containerNos, shippingLine, consigneeName, isoType, validUntil } },
 *   booking?: { found, expired, cancelled, hold, holdReason, usedByOrderCode, data: { bookingNo, containerNos, shippingLine, isoType, isDangerousGoods, maxGrossWeightKg, cutoffTime } },
 *   customs?: { found, cleared, hold, holdReason, technicalError, declarationNo, containerNos },
 *   usages?: { [docKey]: { usedByOrderCode } }
 * }
 * @param {Object} config - { ocrConfidenceMin, maxFileSizeMb, vgmMinKg, vgmMaxKg, requirements?, now? }
 * @returns {{ overallLevel, requiresManualReview, lowConfidenceFields[], errors[], nextStatus, fraudSuspected }}
 */
function evaluateDocuments(order, documents = [], extractedFields = {}, lookups = {}, config = {}) {
  const cfg = { ...DEFAULT_DOC_RULE_CONFIG, ...(config || {}) };
  const now = cfg.now ? new Date(cfg.now) : new Date();
  const serviceType = order?.serviceType;

  if (
    serviceType !== ServiceType.PICKUP_IMPORT_FULL &&
    serviceType !== ServiceType.DROPOFF_EXPORT_FULL
  ) {
    const err = new Error(
      `Loại dịch vụ không hợp lệ (${serviceType}). Hệ thống chỉ hỗ trợ chiều Nhập (PICKUP_IMPORT_FULL) và chiều Xuất (DROPOFF_EXPORT_FULL).`
    );
    err.statusCode = 400;
    throw err;
  }

  const requirements = Array.isArray(cfg.requirements) && cfg.requirements.length > 0
    ? cfg.requirements
    : DEFAULT_REQUIREMENTS_BY_SERVICE[serviceType] || [];

  const activeDocs = (documents || []).filter((d) => d && d.isCurrent !== false);
  const docsByType = new Map();
  for (const d of activeDocs) {
    if (!docsByType.has(d.documentType)) {
      docsByType.set(d.documentType, d);
    }
  }

  const errors = [];
  const lowConfidenceFields = [];
  const stoppedDocIds = new Set();

  const addError = ({
    code,
    level,
    layer,
    orderDocumentId = null,
    documentType = null,
    field = null,
    expectedValue = null,
    actualValue = null,
    responsibleParty = 'Khách hàng',
    messageForCustomer,
    messageForStaff,
  }) => {
    errors.push({
      code,
      level,
      layer,
      orderDocumentId,
      documentType,
      field,
      expectedValue: expectedValue !== null && expectedValue !== undefined ? String(expectedValue) : null,
      actualValue: actualValue !== null && actualValue !== undefined ? String(actualValue) : null,
      responsibleParty,
      messageForCustomer:
        level === DocErrorLevel.D_SUSPECTED_FRAUD
          ? 'Chứng từ đang được xác minh.'
          : messageForCustomer,
      messageForStaff: messageForStaff || messageForCustomer,
    });
  };

  // Kiểm tra ISO 6346 cho số container khách khai báo trên form (Lớp 6 chuẩn hóa sớm)
  const orderContainerNos = (Array.isArray(order?.containerNos) ? order.containerNos : [])
    .map((c) => normalizeCode(c))
    .filter(Boolean);

  for (const contNo of orderContainerNos) {
    const isoCheck = validateIso6346(contNo);
    if (!isoCheck.valid) {
      addError({
        code: 'DOC-15',
        level: DocErrorLevel.C_INVALID,
        layer: 6,
        field: 'containerNo',
        expectedValue: isoCheck.expectedCheckDigit !== null ? `${contNo.slice(0, 10)}${isoCheck.expectedCheckDigit}` : 'Chuẩn ISO 6346 (4 chữ + 7 số)',
        actualValue: contNo,
        responsibleParty: 'Khách hàng',
        messageForCustomer: `Số container "${contNo}" sai chữ số kiểm tra chuẩn ISO 6346. Vui lòng kiểm tra lại.`,
        messageForStaff: `Container "${contNo}" sai check-digit ISO 6346 (expected=${isoCheck.expectedCheckDigit}).`,
      });
    }
  }

  // ==========================================================================
  // LỚP 1 & LỚP 2: Chất lượng file + Đúng loại chứng từ (trượt thì dừng chứng từ đó)
  // ==========================================================================
  for (const doc of activeDocs) {
    const docLabel = DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType;
    const ext = extractedFields[doc.id] || null;
    const maxBytes = (cfg.maxFileSizeMb || 10) * 1024 * 1024;

    // Lớp 1: Định dạng, dung lượng, chất lượng đọc
    const mimeOk = !doc.mimeType || ALLOWED_MIME_TYPES.includes(String(doc.mimeType).toLowerCase());
    const sizeOk = !doc.fileSizeBytes || Number(doc.fileSizeBytes) <= maxBytes;

    if (!mimeOk || !sizeOk) {
      stoppedDocIds.add(doc.id);
      const detail = !mimeOk
        ? `định dạng không hỗ trợ (${doc.mimeType})`
        : `dung lượng vượt quá ${cfg.maxFileSizeMb} MB`;
      addError({
        code: 'DOC-01',
        level: DocErrorLevel.A_TECHNICAL,
        layer: 1,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        responsibleParty: 'Khách hàng',
        messageForCustomer: `Tệp ${docLabel} không hợp lệ (${detail}). Vui lòng tải lại bản PDF/JPG/PNG ≤ ${cfg.maxFileSizeMb} MB.`,
        messageForStaff: `Lớp 1 thất bại cho ${doc.documentType}: ${detail}.`,
      });
      continue;
    }

    if (!ext || ext.technicalError) {
      stoppedDocIds.add(doc.id);
      addError({
        code: 'DOC-01',
        level: DocErrorLevel.A_TECHNICAL,
        layer: 1,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        responsibleParty: 'Hệ thống / Khách hàng',
        messageForCustomer: `Chưa thể đọc được tệp ${docLabel} (AI tạm thời lỗi hoặc ảnh không đọc được). Vui lòng thử lại.`,
        messageForStaff: `OCR lỗi kỹ thuật cho ${doc.documentType}: ${ext?.technicalError || 'missing extraction'}.`,
      });
      continue;
    }

    if (ext.qualityOk === false) {
      stoppedDocIds.add(doc.id);
      const issueLabel = {
        BLUR: 'ảnh bị mờ',
        CROPPED: 'ảnh bị cắt mép',
        MISSING_PAGE: 'thiếu trang',
        UNREADABLE_QR: 'không đọc được mã QR/mã vạch',
      }[ext.qualityIssue] || ext.qualityIssue || 'chất lượng ảnh kém';
      addError({
        code: 'DOC-01',
        level: DocErrorLevel.A_TECHNICAL,
        layer: 1,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        responsibleParty: 'Khách hàng',
        messageForCustomer: `Tệp ${docLabel} chưa đạt chất lượng (${issueLabel}). Vui lòng tải lại bản gốc rõ nét, ưu tiên PDF.`,
        messageForStaff: `Chất lượng file không đạt (${ext.qualityIssue}) cho ${doc.documentType}.`,
      });
      continue;
    }

    // Lớp 2: Đúng loại chứng từ
    if (ext.detectedType && ext.detectedType !== doc.documentType) {
      stoppedDocIds.add(doc.id);
      const actualLabel = DOCUMENT_TYPE_LABELS[ext.detectedType] || ext.detectedType;
      addError({
        code: 'DOC-02',
        level: DocErrorLevel.C_INVALID,
        layer: 2,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        field: 'documentType',
        expectedValue: docLabel,
        actualValue: actualLabel,
        responsibleParty: 'Khách hàng',
        messageForCustomer: `Ô "${docLabel}" đang được tải nhầm chứng từ "${actualLabel}". Vui lòng tải đúng loại chứng từ.`,
        messageForStaff: `Phân loại tài liệu sai: ô yêu cầu ${doc.documentType}, AI nhận diện ${ext.detectedType} (conf=${ext.typeConfidence ?? 'N/A'}).`,
      });
      continue;
    }
  }

  // ==========================================================================
  // LỚP 3: Kiểm tra đủ chứng từ bắt buộc/có điều kiện & đủ trường nội dung
  // ==========================================================================
  const isDG = Boolean(
    order?.isDangerousGoods || lookups?.booking?.data?.isDangerousGoods
  );

  for (const req of requirements) {
    const doc = docsByType.get(req.documentType);
    const reqLabel = DOCUMENT_TYPE_LABELS[req.documentType] || req.documentType;

    // Xử lý chứng từ có điều kiện
    if (!req.required) {
      if (req.documentType === DocumentType.DG_DECLARATION && isDG && !doc) {
        addError({
          code: 'DOC-10',
          level: DocErrorLevel.C_INVALID,
          layer: 3,
          documentType: DocumentType.DG_DECLARATION,
          field: 'DG_DECLARATION',
          responsibleParty: 'Chủ hàng',
          messageForCustomer: 'Lô hàng xuất là hàng nguy hiểm (DG) nhưng chưa có Tờ khai hàng nguy hiểm. Vui lòng bổ sung.',
          messageForStaff: 'Hàng DG thiếu chứng từ DG_DECLARATION.',
        });
      }
      continue;
    }

    if (!doc) {
      if (req.documentType === DocumentType.VGM) {
        addError({
          code: 'DOC-09',
          level: DocErrorLevel.C_INVALID,
          layer: 3,
          documentType: DocumentType.VGM,
          field: 'VGM',
          responsibleParty: 'Chủ hàng',
          messageForCustomer: 'Hồ sơ hạ hàng xuất bị thiếu Phiếu xác nhận khối lượng (VGM). Vui lòng bổ sung.',
          messageForStaff: 'Thiếu chứng từ bắt buộc VGM.',
        });
      } else {
        addError({
          code: 'DOC-03',
          level: DocErrorLevel.C_INVALID,
          layer: 3,
          documentType: req.documentType,
          field: req.documentType,
          responsibleParty: 'Khách hàng',
          messageForCustomer: `Hồ sơ còn thiếu chứng từ bắt buộc: ${reqLabel}. Vui lòng tải lên.`,
          messageForStaff: `Thiếu chứng từ bắt buộc ${req.documentType}.`,
        });
      }
      continue;
    }

    if (stoppedDocIds.has(doc.id)) continue;

    const ext = extractedFields[doc.id];
    const fields = ext?.fields || {};
    const requiredFields = Array.isArray(req.requiredFields) ? req.requiredFields : [];
    const missingFields = [];

    for (const fieldName of requiredFields) {
      const val = getFieldValue(fields, fieldName);
      if (val === null || val === undefined || String(val).trim() === '') {
        missingFields.push(fieldName);
      } else if (CRITICAL_FIELDS.includes(fieldName)) {
        const conf = getFieldConfidence(fields, fieldName);
        if (conf < cfg.ocrConfidenceMin) {
          lowConfidenceFields.push({
            orderDocumentId: doc.id,
            documentType: doc.documentType,
            field: fieldName,
            value: String(val),
            confidence: conf,
          });
        }
      }
    }

    if (req.requiresSignatureOrStamp && !ext.signatureDetected && !ext.stampDetected) {
      missingFields.push('chữ ký/dấu');
    }

    if (missingFields.length > 0) {
      addError({
        code: 'DOC-03',
        level: DocErrorLevel.C_INVALID,
        layer: 3,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        field: missingFields.join(', '),
        responsibleParty: 'Bên phát hành',
        messageForCustomer: `${reqLabel} bị thiếu thông tin bắt buộc: ${missingFields.join(', ')}. Đề nghị bên phát hành cấp lại bản đầy đủ.`,
        messageForStaff: `Thiếu trường bắt buộc trên ${doc.documentType}: ${missingFields.join(', ')}.`,
      });
    }
  }

  // Kiểm tra độ tin cậy các trường quan trọng trên chứng từ có điều kiện (nếu khách có nộp)
  for (const doc of activeDocs) {
    if (stoppedDocIds.has(doc.id)) continue;
    const req = requirements.find((r) => r.documentType === doc.documentType);
    if (req && req.required) continue; // đã kiểm tra ở trên
    const ext = extractedFields[doc.id];
    const fields = ext?.fields || {};
    const requiredFields = Array.isArray(req?.requiredFields) ? req.requiredFields : [];
    const missingFields = [];
    for (const fieldName of requiredFields) {
      const val = getFieldValue(fields, fieldName);
      if (val === null || val === undefined || String(val).trim() === '') {
        missingFields.push(fieldName);
      }
    }
    if (req?.requiresSignatureOrStamp && !ext?.signatureDetected && !ext?.stampDetected) {
      missingFields.push('chữ ký/dấu');
    }
    if (missingFields.length > 0) {
      addError({
        code: 'DOC-03',
        level: DocErrorLevel.C_INVALID,
        layer: 3,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        field: missingFields.join(', '),
        responsibleParty: 'Bên phát hành',
        messageForCustomer: `${DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType} bị thiếu thông tin bắt buộc: ${missingFields.join(', ')}.`,
        messageForStaff: `Chứng từ bổ sung ${doc.documentType} thiếu trường: ${missingFields.join(', ')}.`,
      });
    }
  }

  // ==========================================================================
  // LỚP 4 & LỚP 5: Xác thực với nguồn gốc + Kiểm tra hiệu lực / hold / thông quan
  // ==========================================================================
  const edoDoc = docsByType.get(DocumentType.E_DO);
  const bookingDoc = docsByType.get(DocumentType.BOOKING);
  const customsDoc = docsByType.get(DocumentType.CUSTOMS_CLEARANCE);
  const vgmDoc = docsByType.get(DocumentType.VGM);
  const authDoc = docsByType.get(DocumentType.AUTHORIZATION_LETTER);

  // 4.1 Chiều Nhập: xác thực e-D/O
  if (serviceType === ServiceType.PICKUP_IMPORT_FULL && edoDoc && !stoppedDocIds.has(edoDoc.id)) {
    const ext = extractedFields[edoDoc.id];
    const fields = ext?.fields || {};
    const doNumber = getFieldValue(fields, 'doNumber');
    const ocrContainerNo = normalizeCode(getFieldValue(fields, 'containerNo'));
    const ocrConsignee = getFieldValue(fields, 'consigneeName');
    const ocrValidUntil = getFieldValue(fields, 'validUntil');
    const edoLookup = lookups?.edo;

    if (edoLookup) {
      if (edoLookup.technicalError) {
        addError({
          code: 'DOC-01',
          level: DocErrorLevel.A_TECHNICAL,
          layer: 4,
          orderDocumentId: edoDoc.id,
          documentType: DocumentType.E_DO,
          responsibleParty: 'Hệ thống',
          messageForCustomer: 'Hệ thống tạm thời chưa tra cứu được e-D/O gốc. Hệ thống sẽ tự thử lại.',
          messageForStaff: `Lỗi kỹ thuật tra cứu e-D/O: ${edoLookup.technicalError}`,
        });
      } else if (edoLookup.found === false) {
        addError({
          code: 'DOC-13',
          level: DocErrorLevel.D_SUSPECTED_FRAUD,
          layer: 4,
          orderDocumentId: edoDoc.id,
          documentType: DocumentType.E_DO,
          field: 'doNumber',
          actualValue: doNumber || (ext?.qrPayloads?.[0] || 'N/A'),
          responsibleParty: 'Nội bộ cảng',
          messageForCustomer: 'Chứng từ đang được xác minh.',
          messageForStaff: `e-D/O số "${doNumber || 'N/A'}" / mã QR không tồn tại trong hệ thống gốc NexusPort.`,
        });
      } else {
        // Kiểm tra đã dùng cho đơn khác chưa (DOC-12)
        if (edoLookup.usedByOrderCode) {
          addError({
            code: 'DOC-12',
            level: DocErrorLevel.D_SUSPECTED_FRAUD,
            layer: 4,
            orderDocumentId: edoDoc.id,
            documentType: DocumentType.E_DO,
            field: 'doNumber',
            expectedValue: edoLookup.usedByOrderCode,
            actualValue: doNumber,
            responsibleParty: 'Nội bộ cảng',
            messageForCustomer: 'Chứng từ đang được xác minh.',
            messageForStaff: `e-D/O "${doNumber}" đã được sử dụng cho đơn khác (${edoLookup.usedByOrderCode}).`,
          });
        }

        // Đối chiếu OCR với bản gốc trong hệ thống (DOC-14)
        const origin = edoLookup.data || {};
        if (origin.containerNos?.length && ocrContainerNo) {
          const originConts = origin.containerNos.map(normalizeCode);
          if (!originConts.includes(ocrContainerNo)) {
            addError({
              code: 'DOC-14',
              level: DocErrorLevel.D_SUSPECTED_FRAUD,
              layer: 4,
              orderDocumentId: edoDoc.id,
              documentType: DocumentType.E_DO,
              field: 'containerNo',
              expectedValue: originConts.join(', '),
              actualValue: ocrContainerNo,
              responsibleParty: 'Nội bộ cảng',
              messageForCustomer: 'Chứng từ đang được xác minh.',
              messageForStaff: `Nghi chỉnh sửa e-D/O: số container OCR "${ocrContainerNo}" khác bản gốc "${originConts.join(', ')}".`,
            });
          }
        }
        if (origin.consigneeName && ocrConsignee) {
          const nOrig = normalizeText(origin.consigneeName);
          const nOcr = normalizeText(ocrConsignee);
          if (nOrig !== nOcr) {
            if (isMinorTypo(origin.consigneeName, ocrConsignee)) {
              addError({
                code: 'DOC-11',
                level: DocErrorLevel.B_MINOR,
                layer: 4,
                orderDocumentId: edoDoc.id,
                documentType: DocumentType.E_DO,
                field: 'consigneeName',
                expectedValue: origin.consigneeName,
                actualValue: ocrConsignee,
                responsibleParty: 'Bên phát hành',
                messageForCustomer: `Tên chủ hàng trên e-D/O có sai lệch nhỏ chính tả ("${ocrConsignee}" vs "${origin.consigneeName}"). Nhân viên sẽ duyệt.`,
                messageForStaff: `Sai lệch nhỏ tên chủ hàng: OCR="${ocrConsignee}", gốc="${origin.consigneeName}".`,
              });
            } else {
              addError({
                code: 'DOC-14',
                level: DocErrorLevel.D_SUSPECTED_FRAUD,
                layer: 4,
                orderDocumentId: edoDoc.id,
                documentType: DocumentType.E_DO,
                field: 'consigneeName',
                expectedValue: origin.consigneeName,
                actualValue: ocrConsignee,
                responsibleParty: 'Nội bộ cảng',
                messageForCustomer: 'Chứng từ đang được xác minh.',
                messageForStaff: `Nghi chỉnh sửa tên chủ hàng trên e-D/O: OCR="${ocrConsignee}" khác bản gốc="${origin.consigneeName}".`,
              });
            }
          }
        }

        // Lớp 5: Hiệu lực & Hold hãng tàu
        const validUntilDate = parseDateValue(origin.validUntil || ocrValidUntil);
        if (edoLookup.expired || edoLookup.cancelled || (validUntilDate && validUntilDate < now)) {
          addError({
            code: 'DOC-04',
            level: DocErrorLevel.C_INVALID,
            layer: 5,
            orderDocumentId: edoDoc.id,
            documentType: DocumentType.E_DO,
            field: 'validUntil',
            expectedValue: now.toISOString().slice(0, 10),
            actualValue: validUntilDate ? validUntilDate.toISOString().slice(0, 10) : 'Đã hủy/hết hạn',
            responsibleParty: 'Khách hàng → Hãng tàu',
            messageForCustomer: `e-D/O đã hết hạn hiệu lực (${validUntilDate ? validUntilDate.toISOString().slice(0, 10) : 'đã bị hủy'}). Vui lòng gia hạn e-D/O trên NexusPort hoặc liên hệ hãng tàu.`,
            messageForStaff: `e-D/O "${doNumber}" hết hạn hoặc đã hủy.`,
          });
        }

        if (edoLookup.hold) {
          addError({
            code: 'DOC-06',
            level: DocErrorLevel.C_INVALID,
            layer: 5,
            orderDocumentId: edoDoc.id,
            documentType: DocumentType.E_DO,
            field: 'shippingLineHold',
            actualValue: edoLookup.holdReason || 'HOLD',
            responsibleParty: 'Khách hàng → Hãng tàu',
            messageForCustomer: `Hãng tàu đang giữ container (${edoLookup.holdReason || 'chưa gỡ hold'}). Vui lòng liên hệ hãng tàu gỡ lệnh giữ.`,
            messageForStaff: `e-D/O "${doNumber}" đang bị hãng tàu hold: ${edoLookup.holdReason || 'N/A'}.`,
          });
        }
      }
    } else if (ocrValidUntil) {
      // Fallback kiểm tra ngày hết hạn ngay trên OCR nếu không có bản lookup
      const validUntilDate = parseDateValue(ocrValidUntil);
      if (validUntilDate && validUntilDate < now) {
        addError({
          code: 'DOC-04',
          level: DocErrorLevel.C_INVALID,
          layer: 5,
          orderDocumentId: edoDoc.id,
          documentType: DocumentType.E_DO,
          field: 'validUntil',
          expectedValue: now.toISOString().slice(0, 10),
          actualValue: validUntilDate.toISOString().slice(0, 10),
          responsibleParty: 'Khách hàng → Hãng tàu',
          messageForCustomer: `e-D/O đã hết hạn vào ngày ${validUntilDate.toISOString().slice(0, 10)}. Vui lòng gia hạn e-D/O.`,
          messageForStaff: `e-D/O hết hạn theo ngày OCR (${validUntilDate.toISOString().slice(0, 10)}).`,
        });
      }
    }
  }

  // 4.2 Chiều Xuất: xác thực Booking
  if (serviceType === ServiceType.DROPOFF_EXPORT_FULL && bookingDoc && !stoppedDocIds.has(bookingDoc.id)) {
    const ext = extractedFields[bookingDoc.id];
    const fields = ext?.fields || {};
    const bookingNo = getFieldValue(fields, 'bookingNo');
    const ocrCutoff = getFieldValue(fields, 'cutoffTime');
    const bkLookup = lookups?.booking;

    if (bkLookup) {
      if (bkLookup.technicalError) {
        addError({
          code: 'DOC-01',
          level: DocErrorLevel.A_TECHNICAL,
          layer: 4,
          orderDocumentId: bookingDoc.id,
          documentType: DocumentType.BOOKING,
          responsibleParty: 'Hệ thống',
          messageForCustomer: 'Hệ thống tạm thời chưa tra cứu được Booking gốc. Hệ thống sẽ tự thử lại.',
          messageForStaff: `Lỗi kỹ thuật tra cứu Booking: ${bkLookup.technicalError}`,
        });
      } else if (bkLookup.found === false) {
        addError({
          code: 'DOC-13',
          level: DocErrorLevel.D_SUSPECTED_FRAUD,
          layer: 4,
          orderDocumentId: bookingDoc.id,
          documentType: DocumentType.BOOKING,
          field: 'bookingNo',
          actualValue: bookingNo || 'N/A',
          responsibleParty: 'Nội bộ cảng',
          messageForCustomer: 'Chứng từ đang được xác minh.',
          messageForStaff: `Số Booking "${bookingNo || 'N/A'}" không tồn tại trong hệ thống gốc.`,
        });
      } else {
        if (bkLookup.usedByOrderCode) {
          addError({
            code: 'DOC-12',
            level: DocErrorLevel.D_SUSPECTED_FRAUD,
            layer: 4,
            orderDocumentId: bookingDoc.id,
            documentType: DocumentType.BOOKING,
            field: 'bookingNo',
            expectedValue: bkLookup.usedByOrderCode,
            actualValue: bookingNo,
            responsibleParty: 'Nội bộ cảng',
            messageForCustomer: 'Chứng từ đang được xác minh.',
            messageForStaff: `Booking "${bookingNo}" đã gắn với đơn hiệu lực khác (${bkLookup.usedByOrderCode}).`,
          });
        }
        const origin = bkLookup.data || {};
        const cutoffDate = parseDateValue(origin.cutoffTime || ocrCutoff);
        if (bkLookup.expired || bkLookup.cancelled || (cutoffDate && cutoffDate < now)) {
          addError({
            code: 'DOC-04',
            level: DocErrorLevel.C_INVALID,
            layer: 5,
            orderDocumentId: bookingDoc.id,
            documentType: DocumentType.BOOKING,
            field: 'cutoffTime',
            expectedValue: now.toISOString(),
            actualValue: cutoffDate ? cutoffDate.toISOString() : 'Đã hủy/quá giờ cắt máng',
            responsibleParty: 'Khách hàng → Hãng tàu',
            messageForCustomer: 'Booking đã hết hạn hoặc quá giờ cắt máng (cut-off). Vui lòng liên hệ hãng tàu gia hạn.',
            messageForStaff: `Booking "${bookingNo}" hết hạn / quá giờ cut-off.`,
          });
        }
        if (bkLookup.hold) {
          addError({
            code: 'DOC-06',
            level: DocErrorLevel.C_INVALID,
            layer: 5,
            orderDocumentId: bookingDoc.id,
            documentType: DocumentType.BOOKING,
            field: 'shippingLineHold',
            actualValue: bkLookup.holdReason || 'HOLD',
            responsibleParty: 'Khách hàng → Hãng tàu',
            messageForCustomer: `Hãng tàu đang giữ Booking/container (${bkLookup.holdReason || 'HOLD'}). Vui lòng liên hệ hãng tàu.`,
            messageForStaff: `Booking "${bookingNo}" bị hãng tàu hold.`,
          });
        }
      }
    }
  }

  // 4.3 Hải quan (áp dụng cả chiều Nhập và chiều Xuất)
  if (customsDoc && !stoppedDocIds.has(customsDoc.id)) {
    const ext = extractedFields[customsDoc.id];
    const fields = ext?.fields || {};
    const ocrStatus = normalizeText(getFieldValue(fields, 'clearanceStatus'));
    const customsLookup = lookups?.customs;

    if (customsLookup) {
      if (customsLookup.technicalError) {
        addError({
          code: 'DOC-01',
          level: DocErrorLevel.A_TECHNICAL,
          layer: 4,
          orderDocumentId: customsDoc.id,
          documentType: DocumentType.CUSTOMS_CLEARANCE,
          responsibleParty: 'Hệ thống',
          messageForCustomer: 'Tạm thời chưa kết nối được hệ thống tra cứu hải quan. Hệ thống sẽ tự kiểm tra lại.',
          messageForStaff: `Lỗi tra cứu hải quan: ${customsLookup.technicalError}`,
        });
      } else if (customsLookup.found === false) {
        addError({
          code: 'DOC-13',
          level: DocErrorLevel.D_SUSPECTED_FRAUD,
          layer: 4,
          orderDocumentId: customsDoc.id,
          documentType: DocumentType.CUSTOMS_CLEARANCE,
          field: 'declarationNo',
          actualValue: getFieldValue(fields, 'declarationNo') || 'N/A',
          responsibleParty: 'Nội bộ cảng',
          messageForCustomer: 'Chứng từ đang được xác minh.',
          messageForStaff: `Tờ khai hải quan không tồn tại trên cổng hải quan.`,
        });
      } else if (customsLookup.hold || customsLookup.cleared === false) {
        addError({
          code: 'DOC-05',
          level: DocErrorLevel.C_INVALID,
          layer: 5,
          orderDocumentId: customsDoc.id,
          documentType: DocumentType.CUSTOMS_CLEARANCE,
          field: 'clearanceStatus',
          expectedValue: 'CLEARED',
          actualValue: customsLookup.holdReason || 'CHƯA THÔNG QUAN',
          responsibleParty: 'Khách hàng / Đại lý hải quan',
          messageForCustomer: `Container chưa thông quan hoặc đang bị hải quan giữ (${customsLookup.holdReason || 'chưa đủ điều kiện qua khu vực giám sát'}).`,
          messageForStaff: `Hải quan chưa thông quan / hold: ${customsLookup.holdReason || 'NOT_CLEARED'}.`,
        });
      }
    } else if (ocrStatus && /(CHUA|HOLD|PENDING|REJECT|STOP)/.test(ocrStatus)) {
      addError({
        code: 'DOC-05',
        level: DocErrorLevel.C_INVALID,
        layer: 5,
        orderDocumentId: customsDoc.id,
        documentType: DocumentType.CUSTOMS_CLEARANCE,
        field: 'clearanceStatus',
        expectedValue: 'ĐÃ THÔNG QUAN',
        actualValue: getFieldValue(fields, 'clearanceStatus'),
        responsibleParty: 'Khách hàng / Đại lý hải quan',
        messageForCustomer: 'Chứng từ hải quan thể hiện lô hàng chưa được thông quan. Vui lòng hoàn tất thủ tục hải quan.',
        messageForStaff: `Trạng thái OCR tờ khai chưa thông quan: ${getFieldValue(fields, 'clearanceStatus')}.`,
      });
    }
  }

  // ==========================================================================
  // LỚP 6: Khớp chéo trong cùng đơn
  // ==========================================================================
  // 6.1 Đối chiếu số container, hãng tàu, loại ISO giữa chứng từ và form
  for (const doc of activeDocs) {
    if (stoppedDocIds.has(doc.id)) continue;
    const ext = extractedFields[doc.id];
    const fields = ext?.fields || {};

    const docCont = normalizeCode(getFieldValue(fields, 'containerNo'));
    if (docCont) {
      const isoCheck = validateIso6346(docCont);
      if (!isoCheck.valid && !orderContainerNos.includes(docCont)) {
        addError({
          code: 'DOC-15',
          level: DocErrorLevel.C_INVALID,
          layer: 6,
          orderDocumentId: doc.id,
          documentType: doc.documentType,
          field: 'containerNo',
          expectedValue: isoCheck.expectedCheckDigit !== null ? `${docCont.slice(0, 10)}${isoCheck.expectedCheckDigit}` : 'ISO 6346',
          actualValue: docCont,
          responsibleParty: 'Khách hàng',
          messageForCustomer: `Số container "${docCont}" trên ${DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType} sai chữ số kiểm tra chuẩn ISO 6346.`,
          messageForStaff: `Số container trên ${doc.documentType} sai check-digit ISO 6346: ${docCont}.`,
        });
      }

      if (orderContainerNos.length > 0 && !orderContainerNos.includes(docCont)) {
        addError({
          code: 'DOC-07',
          level: DocErrorLevel.C_INVALID,
          layer: 6,
          orderDocumentId: doc.id,
          documentType: doc.documentType,
          field: 'containerNo',
          expectedValue: orderContainerNos.join(', '),
          actualValue: docCont,
          responsibleParty: 'Khách hàng hoặc bên phát hành',
          messageForCustomer: `Số container trên ${DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType} ("${docCont}") không khớp với đơn đăng ký ("${orderContainerNos.join(', ')}").`,
          messageForStaff: `Lệch số container ở ${doc.documentType}: chứng từ="${docCont}" vs form="${orderContainerNos.join(', ')}".`,
        });
      }
    }

    const docLine = normalizeText(getFieldValue(fields, 'shippingLine'));
    const orderLine = normalizeText(order?.shippingLineCode || order?.shippingLineName);
    if (docLine && orderLine && !docLine.includes(orderLine) && !orderLine.includes(docLine)) {
      if (isMinorTypo(docLine, orderLine)) {
        addError({
          code: 'DOC-11',
          level: DocErrorLevel.B_MINOR,
          layer: 6,
          orderDocumentId: doc.id,
          documentType: doc.documentType,
          field: 'shippingLine',
          expectedValue: order?.shippingLineCode || order?.shippingLineName,
          actualValue: getFieldValue(fields, 'shippingLine'),
          responsibleParty: 'Bên phát hành',
          messageForCustomer: 'Tên hãng tàu trên chứng từ có sai lệch chính tả nhẹ. Nhân viên sẽ rà soát duyệt.',
          messageForStaff: `Sai lệch chính tả nhẹ hãng tàu: OCR="${getFieldValue(fields, 'shippingLine')}" vs form="${order?.shippingLineCode || order?.shippingLineName}".`,
        });
      } else {
        addError({
          code: 'DOC-07',
          level: DocErrorLevel.C_INVALID,
          layer: 6,
          orderDocumentId: doc.id,
          documentType: doc.documentType,
          field: 'shippingLine',
          expectedValue: order?.shippingLineCode || order?.shippingLineName,
          actualValue: getFieldValue(fields, 'shippingLine'),
          responsibleParty: 'Khách hàng hoặc bên phát hành',
          messageForCustomer: `Hãng tàu trên chứng từ ("${getFieldValue(fields, 'shippingLine')}") không khớp với đơn đăng ký ("${order?.shippingLineCode || order?.shippingLineName}").`,
          messageForStaff: `Lệch hãng tàu ở ${doc.documentType}.`,
        });
      }
    }

    const docIso = normalizeCode(getFieldValue(fields, 'isoType'));
    const orderIso = normalizeCode(order?.isoType);
    if (docIso && orderIso && docIso !== orderIso) {
      addError({
        code: 'DOC-07',
        level: DocErrorLevel.C_INVALID,
        layer: 6,
        orderDocumentId: doc.id,
        documentType: doc.documentType,
        field: 'isoType',
        expectedValue: orderIso,
        actualValue: docIso,
        responsibleParty: 'Khách hàng hoặc bên phát hành',
        messageForCustomer: `Loại/kích cỡ container (${docIso}) không khớp với đơn đăng ký (${orderIso}).`,
        messageForStaff: `Lệch ISO type ở ${doc.documentType}: ${docIso} vs ${orderIso}.`,
      });
    }
  }

  // 6.2 Chiều Nhập: Tên chủ hàng trên e-D/O khớp tài khoản đặt, hoặc có Giấy giới thiệu hợp lệ
  if (serviceType === ServiceType.PICKUP_IMPORT_FULL && edoDoc && !stoppedDocIds.has(edoDoc.id)) {
    const edoConsignee =
      lookups?.edo?.data?.consigneeName ||
      getFieldValue(extractedFields[edoDoc.id]?.fields, 'consigneeName');
    const applicantName = order?.customerName || order?.consigneeName;

    if (edoConsignee && applicantName) {
      const nConsignee = normalizeText(edoConsignee);
      const nApplicant = normalizeText(applicantName);
      if (nConsignee !== nApplicant) {
        if (isMinorTypo(edoConsignee, applicantName)) {
          addError({
            code: 'DOC-11',
            level: DocErrorLevel.B_MINOR,
            layer: 6,
            orderDocumentId: edoDoc.id,
            documentType: DocumentType.E_DO,
            field: 'consigneeName',
            expectedValue: applicantName,
            actualValue: edoConsignee,
            responsibleParty: 'Bên phát hành',
            messageForCustomer: `Tên công ty trên e-D/O ("${edoConsignee}") có sai lệch chính tả nhẹ so với tài khoản ("${applicantName}"). Nhân viên sẽ duyệt.`,
            messageForStaff: `Sai lệch nhỏ tên công ty: e-D/O="${edoConsignee}" vs tài khoản="${applicantName}".`,
          });
        } else if (!authDoc || stoppedDocIds.has(authDoc.id)) {
          addError({
            code: 'DOC-08',
            level: DocErrorLevel.C_INVALID,
            layer: 6,
            orderDocumentId: edoDoc.id,
            documentType: DocumentType.AUTHORIZATION_LETTER,
            field: 'consigneeName',
            expectedValue: edoConsignee,
            actualValue: applicantName,
            responsibleParty: 'Khách hàng',
            messageForCustomer: `Tài khoản đặt dịch vụ ("${applicantName}") không phải chủ hàng trên e-D/O ("${edoConsignee}") và chưa có Giấy giới thiệu hợp lệ. Vui lòng bổ sung Giấy giới thiệu.`,
            messageForStaff: `Người đặt "${applicantName}" khác consignee "${edoConsignee}", thiếu AUTHORIZATION_LETTER.`,
          });
        }
      }
    }
  }

  // 6.3 Chiều Xuất: kiểm tra trọng lượng VGM hợp lý so với tải trọng tối đa container
  if (serviceType === ServiceType.DROPOFF_EXPORT_FULL && vgmDoc && !stoppedDocIds.has(vgmDoc.id)) {
    const rawVgm = getFieldValue(extractedFields[vgmDoc.id]?.fields, 'vgmWeightKg');
    const vgmKg = Number(String(rawVgm || '').replace(/[^0-9.]/g, ''));
    const maxAllowed = lookups?.booking?.data?.maxGrossWeightKg || cfg.vgmMaxKg || 35000;
    const minAllowed = cfg.vgmMinKg || 2000;
    if (!Number.isFinite(vgmKg) || vgmKg < minAllowed || vgmKg > maxAllowed) {
      addError({
        code: 'DOC-09',
        level: DocErrorLevel.C_INVALID,
        layer: 6,
        orderDocumentId: vgmDoc.id,
        documentType: DocumentType.VGM,
        field: 'vgmWeightKg',
        expectedValue: `${minAllowed}–${maxAllowed} kg`,
        actualValue: rawVgm || 'N/A',
        responsibleParty: 'Chủ hàng',
        messageForCustomer: `Khối lượng VGM (${rawVgm || 'chưa rõ'} kg) không hợp lý so với tải trọng an toàn container (${minAllowed}–${maxAllowed} kg). Vui lòng khai lại VGM.`,
        messageForStaff: `VGM ngoài ngưỡng an toàn: ${vgmKg} kg (giới hạn ${minAllowed}–${maxAllowed} kg).`,
      });
    }
  }

  // Tính mức cao nhất toàn đơn
  let overallLevel = DocErrorLevel.NONE;
  for (const e of errors) {
    if (LEVEL_RANK[e.level] > LEVEL_RANK[overallLevel]) {
      overallLevel = e.level;
    }
  }

  const requiresManualReview = lowConfidenceFields.length > 0;
  const { status: nextStatus, fraudSuspected } = computeNextOrderStatus({
    overallLevel,
    requiresManualReview,
  });

  return {
    overallLevel,
    requiresManualReview,
    lowConfidenceFields,
    errors,
    nextStatus,
    fraudSuspected,
  };
}

module.exports = {
  validateIso6346,
  assertValidDocTransition,
  computeNextOrderStatus,
  filterCheckResultForCustomer,
  evaluateDocuments,
};
