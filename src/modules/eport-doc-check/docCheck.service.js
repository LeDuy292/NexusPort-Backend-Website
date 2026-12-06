'use strict';

/**
 * Service nghiệp vụ AI Kiểm tra Chứng từ ePort (Chiều Nhập & Chiều Xuất)
 * - Quản lý đơn kiểm tra chứng từ, upload bất biến (SHA-256), idempotency theo orderId + bộ fileHash.
 * - Hàng đợi bất đồng bộ nội bộ (submit trả ngay DOC_CHECKING, worker chạy OCR + tra cứu + evaluateDocuments).
 * - Optimistic locking (version) khi nhân viên duyệt + cơ chế Claim có hết hạn (5 phút).
 * - Chặn thanh toán ở backend nếu trạng thái chưa phải DOC_VALID.
 * - Realtime Socket.IO: doc.check_completed, doc.order_status_changed, doc.fraud_suspected, doc.review_claimed.
 */

const crypto = require('crypto');
const { pool } = require('./docCheck.db');
const { getIO } = require('../../config/socket');
const {
  ServiceType,
  DocumentType,
  DocErrorLevel,
  OrderDocStatus,
  ReviewDecision,
  DEFAULT_DOC_RULE_CONFIG,
} = require('./docCheck.constants');
const {
  evaluateDocuments,
  assertValidDocTransition,
  filterCheckResultForCustomer,
} = require('./docCheck.engine');
const {
  DocumentAiClient,
  ShippingLineClient,
  CustomsClient,
} = require('./docCheck.clients');

const aiClient = new DocumentAiClient();
const shippingLineClient = new ShippingLineClient();
const customsClient = new CustomsClient();

const SUPERVISOR_ROLES = new Set([
  'admin',
  'super_admin',
  'doc_supervisor',
  'port_manager',
  'operations_manager',
]);

const STAFF_ROLES = new Set([
  ...SUPERVISOR_ROLES,
  'doc_staff',
  'dispatcher',
  'cskh',
  'operator',
  'port_staff',
  'gate_officer',
]);

function normalizeRole(user) {
  return String(user?.role || user?.roleCode || '').toLowerCase().trim();
}

function isStaffUser(user) {
  return STAFF_ROLES.has(normalizeRole(user));
}

function isSupervisorUser(user) {
  return SUPERVISOR_ROLES.has(normalizeRole(user));
}

function emitEvent(eventName, payload, rooms = []) {
  try {
    const io = getIO();
    if (!io) return;
    if (rooms.length > 0) {
      for (const room of rooms) {
        io.to(room).emit(eventName, payload);
      }
    }
    io.emit(eventName, payload);
  } catch (err) {
    console.warn(`[ePortDocCheck] Socket emit ${eventName} skipped:`, err.message);
  }
}

async function getActiveRuleConfig() {
  const r = await pool.query(
    `SELECT * FROM eport_doc_rule_configs WHERE scope_key = 'GLOBAL' LIMIT 1`
  );
  if (!r.rows[0]) return { ...DEFAULT_DOC_RULE_CONFIG };
  const row = r.rows[0];
  return {
    id: row.id,
    version: row.version,
    ocrConfidenceMin: Number(row.ocr_confidence_min),
    maxFileSizeMb: Number(row.max_file_size_mb),
    lookupMaxRetries: Number(row.lookup_max_retries),
    reviewSlaMinutes: Number(row.review_sla_minutes),
    fraudSlaMinutes: Number(row.fraud_sla_minutes),
    claimTimeoutMinutes: Number(row.claim_timeout_minutes),
    invalidExpireHours: Number(row.invalid_expire_hours),
    recheckIntervalMinutes: Number(row.recheck_interval_minutes),
    vgmMinKg: Number(row.vgm_min_kg),
    vgmMaxKg: Number(row.vgm_max_kg),
  };
}

async function getRequiredDocuments(serviceType, { dg = false } = {}) {
  if (
    serviceType !== ServiceType.PICKUP_IMPORT_FULL &&
    serviceType !== ServiceType.DROPOFF_EXPORT_FULL
  ) {
    const err = new Error(
      'Hệ thống chỉ hỗ trợ kiểm tra chứng từ chiều Nhập (PICKUP_IMPORT_FULL) và chiều Xuất (DROPOFF_EXPORT_FULL).'
    );
    err.statusCode = 400;
    throw err;
  }

  const r = await pool.query(
    `SELECT * FROM eport_doc_requirements
     WHERE service_type = $1 AND active = TRUE
     ORDER BY display_order ASC`,
    [serviceType]
  );

  return r.rows.map((row) => {
    const isDgRequired =
      row.document_type === DocumentType.DG_DECLARATION && Boolean(dg);
    return {
      id: row.id,
      serviceType: row.service_type,
      documentType: row.document_type,
      required: Boolean(row.required || isDgRequired),
      conditionExpr: row.condition_expr,
      requiredFields: row.required_fields || [],
      requiresSignatureOrStamp: Boolean(row.requires_signature_or_stamp),
      hasQrOrBarcode: Boolean(row.has_qr_or_barcode),
      displayName: row.display_name,
      description: row.description,
      sampleHint: row.sample_hint,
      displayOrder: row.display_order,
    };
  });
}

async function createOrGetOrder(payload, user) {
  const serviceType = payload.serviceType;
  if (
    serviceType !== ServiceType.PICKUP_IMPORT_FULL &&
    serviceType !== ServiceType.DROPOFF_EXPORT_FULL
  ) {
    const err = new Error(
      'Chỉ hỗ trợ tạo hồ sơ chứng từ chiều Nhập (PICKUP_IMPORT_FULL) hoặc chiều Xuất (DROPOFF_EXPORT_FULL).'
    );
    err.statusCode = 400;
    throw err;
  }

  if (payload.externalOrderId) {
    const existing = await pool.query(
      `SELECT * FROM eport_doc_orders WHERE external_order_id = $1 LIMIT 1`,
      [payload.externalOrderId]
    );
    if (existing.rows[0]) {
      const ord = existing.rows[0];
      if (!isStaffUser(user) && String(ord.customer_id) !== String(user.id)) {
        const err = new Error('Bạn không có quyền truy cập hồ sơ của khách hàng khác.');
        err.statusCode = 403;
        throw err;
      }
      // Cập nhật thông tin form nếu đơn đang ở DRAFT / DOC_INVALID
      if (ord.status === OrderDocStatus.DRAFT || ord.status === OrderDocStatus.DOC_INVALID) {
        const updated = await pool.query(
          `UPDATE eport_doc_orders
           SET container_nos = COALESCE($2::jsonb, container_nos),
               shipping_line_code = COALESCE($3, shipping_line_code),
               iso_type = COALESCE($4, iso_type),
               is_dangerous_goods = COALESCE($5, is_dangerous_goods),
               consignee_name = COALESCE($6, consignee_name),
               planned_at = COALESCE($7, planned_at),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [
            ord.id,
            Array.isArray(payload.containerNos) ? JSON.stringify(payload.containerNos) : null,
            payload.shippingLineCode || null,
            payload.isoType || null,
            typeof payload.isDangerousGoods === 'boolean' ? payload.isDangerousGoods : null,
            payload.consigneeName || null,
            payload.plannedAt || null,
          ]
        );
        return updated.rows[0];
      }
      return ord;
    }
  }

  const orderCode =
    payload.orderCode ||
    `DOC-${serviceType === ServiceType.PICKUP_IMPORT_FULL ? 'IMP' : 'EXP'}-${Date.now().toString(36).toUpperCase()}`;

  const ins = await pool.query(
    `INSERT INTO eport_doc_orders (
      order_code, external_order_id, service_type, customer_id, customer_name,
      consignee_name, shipping_line_id, shipping_line_code, container_nos,
      iso_type, is_dangerous_goods, planned_at, status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,'DRAFT')
    RETURNING *`,
    [
      orderCode,
      payload.externalOrderId || null,
      serviceType,
      user.id,
      payload.customerName || user.fullName || user.name || user.email || 'Khách hàng ePort',
      payload.consigneeName || payload.customerName || user.fullName || user.name || null,
      payload.shippingLineId || null,
      payload.shippingLineCode || null,
      JSON.stringify(Array.isArray(payload.containerNos) ? payload.containerNos : []),
      payload.isoType || null,
      Boolean(payload.isDangerousGoods),
      payload.plannedAt || null,
    ]
  );
  return ins.rows[0];
}

async function getOrderAuthorized(orderId, user) {
  const r = await pool.query(`SELECT * FROM eport_doc_orders WHERE id = $1 LIMIT 1`, [orderId]);
  const order = r.rows[0];
  if (!order) {
    const err = new Error('Không tìm thấy hồ sơ chứng từ ePort.');
    err.statusCode = 404;
    throw err;
  }
  if (!isStaffUser(user) && String(order.customer_id) !== String(user.id)) {
    const err = new Error('Bạn không có quyền xem đơn và chứng từ của khách hàng khác.');
    err.statusCode = 403;
    throw err;
  }
  return order;
}

async function uploadOrderDocument(orderId, docPayload, user) {
  const order = await getOrderAuthorized(orderId, user);
  const allowedStatuses = [
    OrderDocStatus.DRAFT,
    OrderDocStatus.DOC_INVALID,
    OrderDocStatus.DOC_CHECKING,
    OrderDocStatus.PENDING_REVIEW,
  ];
  if (!allowedStatuses.includes(order.status)) {
    const err = new Error(`Không thể tải thêm chứng từ khi đơn đang ở trạng thái ${order.status}.`);
    err.statusCode = 409;
    throw err;
  }

  const documentType = docPayload.documentType;
  if (!Object.values(DocumentType).includes(documentType)) {
    const err = new Error(`Loại chứng từ không hợp lệ: ${documentType}.`);
    err.statusCode = 400;
    throw err;
  }

  const fileBuffer = docPayload.fileBuffer
    ? docPayload.fileBuffer
    : Buffer.from(
        String(docPayload.fileBase64 || '').replace(/^data:[^;]+;base64,/, ''),
        'base64'
      );

  const fileHash = crypto
    .createHash('sha256')
    .update(fileBuffer.length > 0 ? fileBuffer : `${docPayload.fileName || 'doc'}-${Date.now()}`)
    .digest('hex');

  const fileSizeBytes = docPayload.fileSizeBytes || fileBuffer.length || 1024;
  const mimeType = docPayload.mimeType || 'application/pdf';
  const fileName = docPayload.fileName || `${documentType.toLowerCase()}.pdf`;
  const fileDataBase64 =
    docPayload.fileBase64 ||
    (fileBuffer.length > 0 && fileBuffer.length <= 2 * 1024 * 1024
      ? `data:${mimeType};base64,${fileBuffer.toString('base64')}`
      : null);

  // Bản cũ của cùng documentType đặt is_current = false (không xóa file gốc)
  await pool.query(
    `UPDATE eport_order_documents
     SET is_current = FALSE
     WHERE order_id = $1 AND document_type = $2 AND is_current = TRUE`,
    [orderId, documentType]
  );

  // Hủy kết quả lượt đang chạy cũ nếu khách tải file mới trong lúc đang kiểm tra
  if (order.status === OrderDocStatus.DOC_CHECKING) {
    await pool.query(
      `UPDATE eport_document_check_runs
       SET superseded = TRUE
       WHERE order_id = $1 AND finished_at IS NULL`,
      [orderId]
    );
  }

  const docId = crypto.randomUUID();
  const protectedUrl = `/api/eport/orders/${orderId}/documents/${docId}/file`;

  const ins = await pool.query(
    `INSERT INTO eport_order_documents (
      id, order_id, document_type, file_name, mime_type, file_size_bytes,
      file_url, file_data_base64, file_hash, uploaded_by, is_current
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)
    RETURNING id, order_id, document_type, file_name, mime_type, file_size_bytes, file_url, file_hash, uploaded_by, uploaded_at, is_current`,
    [
      docId,
      orderId,
      documentType,
      fileName,
      mimeType,
      fileSizeBytes,
      protectedUrl,
      fileDataBase64,
      fileHash,
      user.id,
    ]
  );

  return ins.rows[0];
}

async function removeOrderDocument(orderId, docId, user) {
  const order = await getOrderAuthorized(orderId, user);
  if (order.status !== OrderDocStatus.DRAFT && order.status !== OrderDocStatus.DOC_INVALID) {
    const err = new Error('Chỉ được gỡ chứng từ khi đơn đang ở trạng thái Nháp hoặc Chứng từ lỗi.');
    err.statusCode = 409;
    throw err;
  }

  const upd = await pool.query(
    `UPDATE eport_order_documents
     SET is_current = FALSE
     WHERE id = $1 AND order_id = $2 AND is_current = TRUE
     RETURNING id, document_type, is_current`,
    [docId, orderId]
  );
  if (!upd.rows[0]) {
    const err = new Error('Không tìm thấy chứng từ hiện hành để gỡ.');
    err.statusCode = 404;
    throw err;
  }
  return upd.rows[0];
}

function buildFilesHashKey(docs) {
  const joined = docs
    .map((d) => `${d.document_type}:${d.file_hash}`)
    .sort()
    .join('|');
  if (!joined) return '';
  return crypto.createHash('sha256').update(joined).digest('hex');
}

/**
 * Chạy worker kiểm tra 1 lượt (OCR + tra cứu nguồn gốc + evaluateDocuments + lưu kết quả + phát realtime).
 */
async function executeCheckRun(orderId, checkRunId, { overrideLookups = null } = {}) {
  const startedAt = Date.now();
  const orderRes = await pool.query(`SELECT * FROM eport_doc_orders WHERE id = $1 LIMIT 1`, [orderId]);
  const order = orderRes.rows[0];
  if (!order) return null;

  const cfg = await getActiveRuleConfig();
  const requirements = await getRequiredDocuments(order.service_type, {
    dg: Boolean(order.is_dangerous_goods),
  });

  const docsRes = await pool.query(
    `SELECT * FROM eport_order_documents
     WHERE order_id = $1 AND is_current = TRUE
     ORDER BY uploaded_at ASC`,
    [orderId]
  );
  const currentDocs = docsRes.rows;

  const extractedMap = {};
  for (const doc of currentDocs) {
    const ext = await aiClient.extractDocument(doc);
    extractedMap[doc.id] = ext;

    await pool.query(
      `INSERT INTO eport_document_extractions (
        order_document_id, detected_type, type_confidence, fields,
        qr_payloads, signature_detected, stamp_detected, quality_ok, quality_issue, model_version
      ) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10)`,
      [
        doc.id,
        ext.detectedType || null,
        typeof ext.typeConfidence === 'number' ? ext.typeConfidence : null,
        JSON.stringify(ext.fields || {}),
        JSON.stringify(ext.qrPayloads || []),
        Boolean(ext.signatureDetected),
        Boolean(ext.stampDetected),
        ext.qualityOk !== false && !ext.technicalError,
        ext.qualityIssue || ext.technicalError || null,
        ext.modelVersion || 'nexusport-doc-ai-v1',
      ]
    );
  }

  // Tra cứu nguồn gốc (e-D/O, Booking, Hải quan)
  const lookups = overrideLookups ? { ...overrideLookups } : {};
  const edoDoc = currentDocs.find((d) => d.document_type === DocumentType.E_DO);
  const bookingDoc = currentDocs.find((d) => d.document_type === DocumentType.BOOKING);
  const customsDoc = currentDocs.find((d) => d.document_type === DocumentType.CUSTOMS_CLEARANCE);

  if (!lookups.edo && edoDoc && extractedMap[edoDoc.id]?.qualityOk !== false) {
    const doNo = extractedMap[edoDoc.id]?.fields?.doNumber?.value || null;
    lookups.edo = await shippingLineClient.lookupEdo(pool, {
      doNumber: doNo,
      orderId,
    });
  }

  if (!lookups.booking && bookingDoc && extractedMap[bookingDoc.id]?.qualityOk !== false) {
    const bkNo = extractedMap[bookingDoc.id]?.fields?.bookingNo?.value || null;
    lookups.booking = await shippingLineClient.lookupBooking(pool, {
      bookingNo: bkNo,
      orderId,
    });
  }

  if (!lookups.customs && customsDoc && extractedMap[customsDoc.id]?.qualityOk !== false) {
    const declNo = extractedMap[customsDoc.id]?.fields?.declarationNo?.value || null;
    const blNo =
      lookups.edo?.data?.blNumber ||
      (edoDoc ? extractedMap[edoDoc.id]?.fields?.blNumber?.value : null) ||
      null;
    lookups.customs = await customsClient.lookupDeclaration(pool, {
      declarationNo: declNo,
      containerNos: order.container_nos || [],
      serviceType: order.service_type,
      blNumber: blNo,
    });
  }

  // Kiểm tra xem lượt này có bị superseded bởi file mới trong lúc đang OCR không
  const runCheck = await pool.query(
    `SELECT superseded FROM eport_document_check_runs WHERE id = $1`,
    [checkRunId]
  );
  if (runCheck.rows[0]?.superseded) {
    return null;
  }

  const evalResult = evaluateDocuments(
    {
      id: order.id,
      serviceType: order.service_type,
      containerNos: order.container_nos || [],
      shippingLineCode: order.shipping_line_code,
      isoType: order.iso_type,
      isDangerousGoods: order.is_dangerous_goods,
      customerName: order.customer_name,
      consigneeName: order.consignee_name,
      plannedAt: order.planned_at,
    },
    currentDocs.map((d) => ({
      id: d.id,
      documentType: d.document_type,
      fileName: d.file_name,
      mimeType: d.mime_type,
      fileSizeBytes: Number(d.file_size_bytes),
      isCurrent: d.is_current,
    })),
    extractedMap,
    lookups,
    { ...cfg, requirements }
  );

  // Lưu chi tiết lỗi bất biến
  for (const e of evalResult.errors) {
    await pool.query(
      `INSERT INTO eport_document_check_errors (
        check_run_id, order_document_id, code, level, layer, field,
        expected_value, actual_value, responsible_party, message_for_customer, message_for_staff
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        checkRunId,
        e.orderDocumentId || null,
        e.code,
        e.level,
        e.layer || 3,
        e.field || null,
        e.expectedValue || null,
        e.actualValue || null,
        e.responsibleParty || null,
        e.messageForCustomer,
        e.messageForStaff,
      ]
    );
  }

  const durationMs = Date.now() - startedAt;
  await pool.query(
    `UPDATE eport_document_check_runs
     SET overall_level = $2, requires_manual_review = $3, duration_ms = $4, finished_at = NOW()
     WHERE id = $1`,
    [checkRunId, evalResult.overallLevel, evalResult.requiresManualReview, durationMs]
  );

  // Cập nhật trạng thái đơn (tuân thủ bảng chuyển trạng thái)
  const nextStatus = evalResult.nextStatus;
  if (order.status !== nextStatus) {
    assertValidDocTransition(order.status, nextStatus);
  }

  await pool.query(
    `UPDATE eport_doc_orders
     SET status = $2,
         doc_check_level = $3,
         fraud_suspected = $4,
         last_check_run_id = $5,
         doc_invalid_since = CASE WHEN $2 = 'DOC_INVALID' THEN COALESCE(doc_invalid_since, NOW()) ELSE NULL END,
         version = version + 1,
         updated_at = NOW()
     WHERE id = $1`,
    [orderId, nextStatus, evalResult.overallLevel, evalResult.fraudSuspected, checkRunId]
  );

  // Nếu DOC_VALID → ghi nhận sử dụng số chứng từ (DocumentUsage) để chống tái sử dụng ở đơn khác
  if (nextStatus === OrderDocStatus.DOC_VALID) {
    const docUsagePairs = [];
    if (edoDoc && extractedMap[edoDoc.id]?.fields?.doNumber?.value) {
      docUsagePairs.push({ no: extractedMap[edoDoc.id].fields.doNumber.value, type: DocumentType.E_DO });
    }
    if (bookingDoc && extractedMap[bookingDoc.id]?.fields?.bookingNo?.value) {
      docUsagePairs.push({ no: extractedMap[bookingDoc.id].fields.bookingNo.value, type: DocumentType.BOOKING });
    }
    for (const pair of docUsagePairs) {
      await pool.query(
        `INSERT INTO eport_document_usages (document_no, document_type, order_id, active)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT DO NOTHING`,
        [pair.no, pair.type, orderId]
      );
    }
  }

  console.log(
    `[ePortDocCheck] orderId=${orderId} checkRunId=${checkRunId} level=${evalResult.overallLevel} nextStatus=${nextStatus} durationMs=${durationMs}`
  );

  // Phát realtime events theo kênh customer:{id} và doc-review
  const customerRoom = `customer:${order.customer_id}`;
  emitEvent(
    'doc.check_completed',
    {
      orderId,
      orderCode: order.order_code,
      checkRunId,
      status: nextStatus,
      durationMs,
    },
    [customerRoom, 'doc-review']
  );
  emitEvent(
    'doc.order_status_changed',
    { orderId, orderCode: order.order_code, previousStatus: order.status, status: nextStatus },
    [customerRoom, 'doc-review']
  );
  if (evalResult.fraudSuspected) {
    emitEvent(
      'doc.fraud_suspected',
      {
        orderId,
        orderCode: order.order_code,
        serviceType: order.service_type,
        checkRunId,
        message: `Cảnh báo nghi giả mạo chứng từ trên đơn ${order.order_code}`,
      },
      ['doc-review']
    );
  }

  return { checkRunId, durationMs, ...evalResult };
}

/**
 * Khách gửi kiểm tra chứng từ:
 * - Idempotent theo orderId + tập fileHash: gửi trùng cùng bộ file trả lại kết quả cũ.
 * - Chuyển trạng thái -> DOC_CHECKING và đẩy vào hàng đợi bất đồng bộ (hoặc chạy đồng bộ nếu sync=true khi test).
 */
async function submitDocumentsForCheck(orderId, user, { trigger = 'UPLOAD', sync = false } = {}) {
  const order = await getOrderAuthorized(orderId, user);
  const docsRes = await pool.query(
    `SELECT * FROM eport_order_documents WHERE order_id = $1 AND is_current = TRUE`,
    [orderId]
  );
  const filesHashKey = buildFilesHashKey(docsRes.rows);

  // Idempotency: nếu gửi lại cùng bộ fileHash khi đang kiểm tra hoặc đã kiểm tra xong
  if (trigger === 'UPLOAD' && filesHashKey) {
    const prevRun = await pool.query(
      `SELECT id, overall_level, finished_at FROM eport_document_check_runs
       WHERE order_id = $1 AND files_hash_key = $2 AND superseded = FALSE
       ORDER BY started_at DESC LIMIT 1`,
      [orderId, filesHashKey]
    );
    if (prevRun.rows[0] && order.status !== OrderDocStatus.DRAFT) {
      return {
        orderId,
        checkRunId: prevRun.rows[0].id,
        status: order.status,
        idempotentReplay: true,
      };
    }
  }

  if (order.status !== OrderDocStatus.DOC_CHECKING) {
    assertValidDocTransition(order.status, OrderDocStatus.DOC_CHECKING);
    await pool.query(
      `UPDATE eport_doc_orders SET status = 'DOC_CHECKING', version = version + 1, updated_at = NOW() WHERE id = $1`,
      [orderId]
    );
  }

  const runIns = await pool.query(
    `INSERT INTO eport_document_check_runs (order_id, trigger, files_hash_key)
     VALUES ($1, $2, $3) RETURNING id`,
    [orderId, trigger, filesHashKey || null]
  );
  const checkRunId = runIns.rows[0].id;

  if (sync) {
    const result = await executeCheckRun(orderId, checkRunId);
    return { orderId, checkRunId, status: result?.nextStatus || OrderDocStatus.DOC_CHECKING, idempotentReplay: false };
  }

  // Đẩy vào hàng đợi bất đồng bộ (API trả ngay DOC_CHECKING)
  setImmediate(() => {
    executeCheckRun(orderId, checkRunId).catch((err) => {
      console.error(`[ePortDocCheck] Async worker failed orderId=${orderId} checkRunId=${checkRunId}:`, err);
    });
  });

  return { orderId, checkRunId, status: OrderDocStatus.DOC_CHECKING, idempotentReplay: false };
}

async function getLatestDocumentCheck(orderId, user) {
  const order = await getOrderAuthorized(orderId, user);
  const cfg = await getActiveRuleConfig();

  const docsRes = await pool.query(
    `SELECT d.id, d.document_type, d.file_name, d.mime_type, d.file_size_bytes, d.file_url, d.file_hash,
            d.uploaded_at, d.is_current,
            e.detected_type, e.type_confidence, e.fields, e.qr_payloads,
            e.signature_detected, e.stamp_detected, e.quality_ok, e.quality_issue, e.model_version
     FROM eport_order_documents d
     LEFT JOIN LATERAL (
       SELECT * FROM eport_document_extractions
       WHERE order_document_id = d.id
       ORDER BY created_at DESC LIMIT 1
     ) e ON TRUE
     WHERE d.order_id = $1
     ORDER BY d.is_current DESC, d.uploaded_at DESC`,
    [orderId]
  );

  const runRes = await pool.query(
    `SELECT * FROM eport_document_check_runs
     WHERE order_id = $1 AND superseded = FALSE
     ORDER BY started_at DESC LIMIT 1`,
    [orderId]
  );
  const latestRun = runRes.rows[0] || null;

  let rawErrors = [];
  if (latestRun) {
    const errRes = await pool.query(
      `SELECT e.*, d.document_type
       FROM eport_document_check_errors e
       LEFT JOIN eport_order_documents d ON d.id = e.order_document_id
       WHERE e.check_run_id = $1
       ORDER BY e.layer ASC, e.created_at ASC`,
      [latestRun.id]
    );
    rawErrors = errRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      level: r.level,
      layer: r.layer,
      orderDocumentId: r.order_document_id,
      documentType: r.document_type,
      field: r.field,
      expectedValue: r.expected_value,
      actualValue: r.actual_value,
      responsibleParty: r.responsible_party,
      messageForCustomer: r.message_for_customer,
      messageForStaff: r.message_for_staff,
    }));
  }

  const reviewsRes = await pool.query(
    `SELECT id, reviewer_name, reviewer_role, decision, note, retrain_queued, previous_status, next_status, created_at
     FROM eport_document_reviews
     WHERE order_id = $1
     ORDER BY created_at DESC`,
    [orderId]
  );

  const staffView = isStaffUser(user);
  const baseCheck = {
    overallLevel: latestRun?.overall_level || DocErrorLevel.NONE,
    requiresManualReview: Boolean(latestRun?.requires_manual_review),
    fraudSuspected: Boolean(order.fraud_suspected),
    errors: rawErrors,
  };

  const finalCheck = staffView
    ? baseCheck
    : filterCheckResultForCustomer(baseCheck, cfg.fraudSlaMinutes);

  return {
    order: {
      id: order.id,
      orderCode: order.order_code,
      externalOrderId: order.external_order_id,
      serviceType: order.service_type,
      customerId: order.customer_id,
      customerName: order.customer_name,
      consigneeName: order.consignee_name,
      shippingLineCode: order.shipping_line_code,
      containerNos: order.container_nos || [],
      isoType: order.iso_type,
      isDangerousGoods: order.is_dangerous_goods,
      plannedAt: order.planned_at,
      status: order.status,
      canProceedToPayment: order.status === OrderDocStatus.DOC_VALID,
      version: order.version,
      claimedBy: order.claimed_by,
      claimedByName: order.claimed_by_name,
      claimExpiresAt: order.claim_expires_at,
      lastHandledByName: order.last_handled_by_name,
      lastHandledAt: order.last_handled_at,
      ...(staffView ? { fraudSuspected: Boolean(order.fraud_suspected) } : {}),
    },
    checkRun: latestRun
      ? {
          id: latestRun.id,
          trigger: latestRun.trigger,
          durationMs: latestRun.duration_ms,
          startedAt: latestRun.started_at,
          finishedAt: latestRun.finished_at,
        }
      : null,
    ...finalCheck,
    documents: docsRes.rows.map((d) => ({
      id: d.id,
      documentType: d.document_type,
      fileName: d.file_name,
      mimeType: d.mime_type,
      fileSizeBytes: Number(d.file_size_bytes),
      fileUrl: d.file_url,
      fileHash: d.file_hash,
      uploadedAt: d.uploaded_at,
      isCurrent: d.is_current,
      extraction: d.detected_type
        ? {
            detectedType: d.detected_type,
            typeConfidence: d.type_confidence ? Number(d.type_confidence) : null,
            fields: d.fields || {},
            qrPayloads: d.qr_payloads || [],
            signatureDetected: d.signature_detected,
            stampDetected: d.stamp_detected,
            qualityOk: d.quality_ok,
            qualityIssue: d.quality_issue,
            modelVersion: d.model_version,
          }
        : null,
    })),
    reviews: staffView ? reviewsRes.rows : [],
  };
}

/**
 * Chặn thanh toán / xác nhận ở backend nếu trạng thái chứng từ chưa phải DOC_VALID.
 */
async function assertOrderDocsValidForPayment(orderId, user) {
  const order = await getOrderAuthorized(orderId, user);
  if (order.status !== OrderDocStatus.DOC_VALID) {
    const err = new Error(
      `Không thể chuyển sang thanh toán / xác nhận đơn vì hồ sơ chứng từ chưa hợp lệ (trạng thái hiện tại: ${order.status}).`
    );
    err.statusCode = 409;
    err.code = 'DOCUMENTS_NOT_VALID_FOR_PAYMENT';
    throw err;
  }
  return { orderId: order.id, status: order.status, allowed: true };
}

/**
 * Hàng đợi duyệt cho nhân viên thủ tục (sắp ưu tiên đơn nghi giả mạo + ngày thực hiện gần + chờ lâu nhất).
 */
async function listStaffReviewQueue(filters = {}) {
  const clauses = [];
  const params = [];

  if (filters.status) {
    params.push(filters.status);
    clauses.push(`o.status = $${params.length}`);
  } else {
    clauses.push(`o.status IN ('PENDING_REVIEW', 'DOC_INVALID', 'DOC_VALID', 'REJECTED_FRAUD')`);
  }

  if (filters.fraud === 'true' || filters.fraud === true) {
    clauses.push(`o.fraud_suspected = TRUE`);
  }
  if (filters.serviceType) {
    params.push(filters.serviceType);
    clauses.push(`o.service_type = $${params.length}`);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const r = await pool.query(
    `SELECT o.*,
            (SELECT COUNT(*)::int FROM eport_order_documents d WHERE d.order_id = o.id AND d.is_current = TRUE) AS doc_count,
            (SELECT COUNT(*)::int FROM eport_document_check_errors e WHERE e.check_run_id = o.last_check_run_id) AS error_count
     FROM eport_doc_orders o
     ${whereSql}
     ORDER BY o.fraud_suspected DESC, COALESCE(o.planned_at, o.created_at) ASC, o.created_at ASC
     LIMIT 100`,
    params
  );

  const now = Date.now();
  return r.rows.map((o) => {
    const claimActive = o.claimed_by && o.claim_expires_at && new Date(o.claim_expires_at).getTime() > now;
    return {
      id: o.id,
      orderCode: o.order_code,
      serviceType: o.service_type,
      customerName: o.customer_name,
      consigneeName: o.consignee_name,
      containerNos: o.container_nos || [],
      shippingLineCode: o.shipping_line_code,
      isDangerousGoods: o.is_dangerous_goods,
      status: o.status,
      docCheckLevel: o.doc_check_level,
      fraudSuspected: o.fraud_suspected,
      version: o.version,
      docCount: o.doc_count,
      errorCount: o.error_count,
      claimedBy: claimActive ? o.claimed_by : null,
      claimedByName: claimActive ? o.claimed_by_name : null,
      claimExpiresAt: claimActive ? o.claim_expires_at : null,
      lastHandledByName: o.last_handled_by_name,
      lastHandledAt: o.last_handled_at,
      plannedAt: o.planned_at,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    };
  });
}

/**
 * Nhân viên nhận xử lý (Claim) — tự hết hạn sau claimTimeoutMinutes (mặc định 5 phút).
 */
async function claimOrderForReview(orderId, user) {
  const cfg = await getActiveRuleConfig();
  const r = await pool.query(`SELECT * FROM eport_doc_orders WHERE id = $1 LIMIT 1`, [orderId]);
  const order = r.rows[0];
  if (!order) {
    const err = new Error('Không tìm thấy đơn.');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  if (
    order.claimed_by &&
    String(order.claimed_by) !== String(user.id) &&
    order.claim_expires_at &&
    new Date(order.claim_expires_at) > now
  ) {
    const err = new Error(
      `Đơn đang được xử lý bởi ${order.claimed_by_name || 'nhân viên khác'} (đến ${new Date(order.claim_expires_at).toLocaleTimeString('vi-VN')}).`
    );
    err.statusCode = 409;
    err.code = 'ORDER_ALREADY_CLAIMED';
    throw err;
  }

  const expiresAt = new Date(now.getTime() + cfg.claimTimeoutMinutes * 60 * 1000);
  const staffName = user.fullName || user.name || user.email || 'Nhân viên thủ tục';

  await pool.query(
    `UPDATE eport_doc_orders
     SET claimed_by = $2, claimed_by_name = $3, claimed_at = NOW(), claim_expires_at = $4, updated_at = NOW()
     WHERE id = $1`,
    [orderId, user.id, staffName, expiresAt.toISOString()]
  );

  emitEvent(
    'doc.review_claimed',
    { orderId, orderCode: order.order_code, claimedBy: user.id, claimedByName: staffName, claimExpiresAt: expiresAt.toISOString() },
    ['doc-review']
  );

  return { orderId, claimedBy: user.id, claimedByName: staffName, claimExpiresAt: expiresAt.toISOString() };
}

/**
 * Nhân viên ra quyết định duyệt: APPROVED / REJECTED / FRAUD_CONFIRMED / FRAUD_CLEARED
 * - Optimistic locking bằng `version`: nếu có người duyệt trước → HTTP 409 kèm "Đơn đã được [tên] xử lý lúc [giờ]".
 * - Chỉ DOC_SUPERVISOR / ADMIN được xác nhận hoặc gỡ mức D.
 * - Duyệt ngoại lệ / gỡ nghi ngờ / từ chối bắt buộc ghi chú.
 */
async function submitStaffDecision(orderId, { decision, version, note }, user) {
  if (!Object.values(ReviewDecision).includes(decision)) {
    const err = new Error(`Quyết định không hợp lệ: ${decision}.`);
    err.statusCode = 400;
    throw err;
  }
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    const err = new Error('Thiếu tham số version (optimistic locking) để duyệt đơn.');
    err.statusCode = 400;
    throw err;
  }

  const isFraudAction =
    decision === ReviewDecision.FRAUD_CONFIRMED ||
    decision === ReviewDecision.FRAUD_CLEARED;
  if (isFraudAction && !isSupervisorUser(user)) {
    const err = new Error('Chỉ nhân viên cấp cao (DOC_SUPERVISOR / ADMIN) mới được xác nhận hoặc gỡ nghi ngờ giả mạo (mức D).');
    err.statusCode = 403;
    throw err;
  }

  const trimmedNote = String(note || '').trim();
  const currentRes = await pool.query(`SELECT * FROM eport_doc_orders WHERE id = $1 LIMIT 1`, [orderId]);
  const order = currentRes.rows[0];
  if (!order) {
    const err = new Error('Không tìm thấy đơn.');
    err.statusCode = 404;
    throw err;
  }

  const isExceptionApproval =
    decision === ReviewDecision.APPROVED &&
    (order.doc_check_level === DocErrorLevel.B_MINOR ||
      order.doc_check_level === DocErrorLevel.C_INVALID ||
      order.fraud_suspected);

  if ((isExceptionApproval || decision === ReviewDecision.REJECTED || isFraudAction) && !trimmedNote) {
    const err = new Error('Bắt buộc phải nhập ghi chú / lý do khi duyệt ngoại lệ, từ chối hoặc xử lý nghi giả mạo.');
    err.statusCode = 400;
    throw err;
  }

  let nextStatus = OrderDocStatus.DOC_VALID;
  if (decision === ReviewDecision.REJECTED) nextStatus = OrderDocStatus.DOC_INVALID;
  if (decision === ReviewDecision.FRAUD_CONFIRMED) nextStatus = OrderDocStatus.REJECTED_FRAUD;
  if (decision === ReviewDecision.FRAUD_CLEARED || decision === ReviewDecision.APPROVED) {
    nextStatus = OrderDocStatus.DOC_VALID;
  }

  if (order.status !== nextStatus) {
    assertValidDocTransition(order.status, nextStatus);
  }

  const staffName = user.fullName || user.name || user.email || 'Nhân viên thủ tục';
  const staffRole = normalizeRole(user);

  // Optimistic locking atomic UPDATE
  const upd = await pool.query(
    `UPDATE eport_doc_orders
     SET status = $3,
         fraud_suspected = CASE WHEN $4 = 'FRAUD_CLEARED' THEN FALSE ELSE fraud_suspected END,
         version = version + 1,
         claimed_by = NULL,
         claimed_by_name = NULL,
         claim_expires_at = NULL,
         last_handled_by = $5,
         last_handled_by_name = $6,
         last_handled_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND version = $2
     RETURNING *`,
    [orderId, version, nextStatus, decision, user.id, staffName]
  );

  if (!upd.rows[0]) {
    // Đọc lại thông tin người vừa xử lý để báo chính xác cho giao diện
    const latest = (await pool.query(`SELECT last_handled_by_name, last_handled_at, version, status FROM eport_doc_orders WHERE id = $1`, [orderId])).rows[0];
    const who = latest?.last_handled_by_name || 'nhân viên khác';
    const when = latest?.last_handled_at
      ? new Date(latest.last_handled_at).toLocaleTimeString('vi-VN')
      : 'vừa xong';
    const err = new Error(`Đơn đã được ${who} xử lý lúc ${when}. Giao diện sẽ tải lại dữ liệu mới.`);
    err.statusCode = 409;
    err.code = 'OPTIMISTIC_LOCK_CONFLICT';
    err.handledBy = who;
    err.handledAt = latest?.last_handled_at;
    throw err;
  }

  // Đẩy vào retrainQueue nếu nhân viên gỡ nghi ngờ mức D hoặc duyệt cho qua sau khi AI báo lỗi C/D
  const retrainQueued =
    decision === ReviewDecision.FRAUD_CLEARED ||
    (decision === ReviewDecision.APPROVED &&
      (order.doc_check_level === DocErrorLevel.C_INVALID ||
        order.doc_check_level === DocErrorLevel.D_SUSPECTED_FRAUD));

  await pool.query(
    `INSERT INTO eport_document_reviews (
      order_id, reviewer_id, reviewer_name, reviewer_role, decision, note,
      retrain_queued, previous_status, next_status
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      orderId,
      user.id,
      staffName,
      staffRole,
      decision,
      trimmedNote || null,
      retrainQueued,
      order.status,
      nextStatus,
    ]
  );

  // Nếu đơn bị khóa do giả mạo → giải phóng DocumentUsage nếu có
  if (nextStatus === OrderDocStatus.REJECTED_FRAUD) {
    await pool.query(`UPDATE eport_document_usages SET active = FALSE WHERE order_id = $1`, [orderId]);
  }

  emitEvent(
    'doc.order_status_changed',
    {
      orderId,
      orderCode: order.order_code,
      previousStatus: order.status,
      status: nextStatus,
      decision,
      handledBy: staffName,
    },
    [`customer:${order.customer_id}`, 'doc-review']
  );

  return {
    orderId,
    status: nextStatus,
    version: upd.rows[0].version,
    decision,
    retrainQueued,
    handledBy: staffName,
  };
}

/**
 * Tải file chứng từ nội bộ (kiểm tra quyền truy cập — không public).
 */
async function getProtectedDocumentFile(orderId, docId, user) {
  await getOrderAuthorized(orderId, user);
  const r = await pool.query(
    `SELECT file_name, mime_type, file_data_base64 FROM eport_order_documents WHERE id = $1 AND order_id = $2 LIMIT 1`,
    [docId, orderId]
  );
  if (!r.rows[0]) {
    const err = new Error('Không tìm thấy tệp chứng từ.');
    err.statusCode = 404;
    throw err;
  }
  return r.rows[0];
}

// ============================================================================
// ADMIN: Cấu hình & KPI
// ============================================================================

async function listAllDocRequirements() {
  const r = await pool.query(
    `SELECT * FROM eport_doc_requirements ORDER BY service_type ASC, display_order ASC`
  );
  return r.rows;
}

async function updateDocRequirement(id, payload, user) {
  const upd = await pool.query(
    `UPDATE eport_doc_requirements
     SET required = COALESCE($2, required),
         condition_expr = COALESCE($3, condition_expr),
         required_fields = COALESCE($4::jsonb, required_fields),
         requires_signature_or_stamp = COALESCE($5, requires_signature_or_stamp),
         display_name = COALESCE($6, display_name),
         description = COALESCE($7, description),
         active = COALESCE($8, active),
         updated_by = $9,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      typeof payload.required === 'boolean' ? payload.required : null,
      payload.conditionExpr !== undefined ? payload.conditionExpr : null,
      Array.isArray(payload.requiredFields) ? JSON.stringify(payload.requiredFields) : null,
      typeof payload.requiresSignatureOrStamp === 'boolean' ? payload.requiresSignatureOrStamp : null,
      payload.displayName || null,
      payload.description !== undefined ? payload.description : null,
      typeof payload.active === 'boolean' ? payload.active : null,
      user.id,
    ]
  );
  return upd.rows[0];
}

async function updateDocRuleConfig(payload, user) {
  const current = await getActiveRuleConfig();
  const nextVersion = (current.version || 1) + 1;
  const upd = await pool.query(
    `UPDATE eport_doc_rule_configs
     SET version = $1,
         ocr_confidence_min = COALESCE($2, ocr_confidence_min),
         max_file_size_mb = COALESCE($3, max_file_size_mb),
         lookup_max_retries = COALESCE($4, lookup_max_retries),
         review_sla_minutes = COALESCE($5, review_sla_minutes),
         fraud_sla_minutes = COALESCE($6, fraud_sla_minutes),
         claim_timeout_minutes = COALESCE($7, claim_timeout_minutes),
         invalid_expire_hours = COALESCE($8, invalid_expire_hours),
         recheck_interval_minutes = COALESCE($9, recheck_interval_minutes),
         vgm_min_kg = COALESCE($10, vgm_min_kg),
         vgm_max_kg = COALESCE($11, vgm_max_kg),
         updated_by = $12,
         updated_at = NOW()
     WHERE scope_key = 'GLOBAL'
     RETURNING *`,
    [
      nextVersion,
      payload.ocrConfidenceMin ?? null,
      payload.maxFileSizeMb ?? null,
      payload.lookupMaxRetries ?? null,
      payload.reviewSlaMinutes ?? null,
      payload.fraudSlaMinutes ?? null,
      payload.claimTimeoutMinutes ?? null,
      payload.invalidExpireHours ?? null,
      payload.recheckIntervalMinutes ?? null,
      payload.vgmMinKg ?? null,
      payload.vgmMaxKg ?? null,
      user.id,
    ]
  );
  if (upd.rows[0]) {
    await pool.query(
      `INSERT INTO eport_doc_rule_config_history (config_id, version, snapshot, changed_by, change_reason)
       VALUES ($1, $2, $3::jsonb, $4, $5)`,
      [upd.rows[0].id, nextVersion, JSON.stringify(upd.rows[0]), user.id, payload.reason || 'Cập nhật cấu hình']
    );
  }
  return getActiveRuleConfig();
}

async function listErrorCatalog() {
  const r = await pool.query(`SELECT * FROM eport_doc_error_catalog ORDER BY code ASC`);
  return r.rows;
}

async function updateErrorCatalogItem(code, payload, user) {
  const upd = await pool.query(
    `UPDATE eport_doc_error_catalog
     SET title = COALESCE($2, title),
         level = COALESCE($3, level),
         responsible_party = COALESCE($4, responsible_party),
         message_template = COALESCE($5, message_template),
         remediation_hint = COALESCE($6, remediation_hint),
         active = COALESCE($7, active),
         updated_by = $8,
         updated_at = NOW()
     WHERE code = $1
     RETURNING *`,
    [
      code,
      payload.title || null,
      payload.level || null,
      payload.responsibleParty || null,
      payload.messageTemplate || null,
      payload.remediationHint !== undefined ? payload.remediationHint : null,
      typeof payload.active === 'boolean' ? payload.active : null,
      user.id,
    ]
  );
  return upd.rows[0];
}

async function getDocCheckStats({ from, to } = {}) {
  const params = [];
  const dateFilter = [];
  if (from) {
    params.push(from);
    dateFilter.push(`started_at >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    dateFilter.push(`started_at <= $${params.length}`);
  }
  const whereRuns = dateFilter.length ? `WHERE ${dateFilter.join(' AND ')}` : '';

  const [runsRes, ordersRes, reviewsRes, byCodeRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total_runs,
              COALESCE(AVG(duration_ms), 0)::int AS avg_duration_ms,
              COUNT(*) FILTER (WHERE requires_manual_review = TRUE)::int AS low_conf_runs
       FROM eport_document_check_runs ${whereRuns}`,
      params
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_orders,
              COUNT(*) FILTER (WHERE status = 'DOC_VALID')::int AS valid_orders,
              COUNT(*) FILTER (WHERE status = 'DOC_INVALID')::int AS invalid_orders,
              COUNT(*) FILTER (WHERE status = 'PENDING_REVIEW')::int AS pending_review_orders,
              COUNT(*) FILTER (WHERE status = 'REJECTED_FRAUD')::int AS fraud_orders,
              COUNT(*) FILTER (WHERE service_type = 'PICKUP_IMPORT_FULL')::int AS import_orders,
              COUNT(*) FILTER (WHERE service_type = 'DROPOFF_EXPORT_FULL')::int AS export_orders
       FROM eport_doc_orders`
    ),
    pool.query(
      `SELECT COUNT(*)::int AS total_reviews,
              COUNT(*) FILTER (WHERE retrain_queued = TRUE)::int AS ai_false_positives
       FROM eport_document_reviews`
    ),
    pool.query(
      `SELECT code, level, COUNT(*)::int AS count
       FROM eport_document_check_errors
       GROUP BY code, level
       ORDER BY count DESC`
    ),
  ]);

  const runs = runsRes.rows[0] || {};
  const orders = ordersRes.rows[0] || {};
  const reviews = reviewsRes.rows[0] || {};

  const totalOrders = orders.total_orders || 0;
  const totalRuns = runs.total_runs || 0;
  const manualReviewRate = totalOrders > 0 ? Number(((orders.pending_review_orders / totalOrders) * 100).toFixed(1)) : 0;
  const falsePositiveRate = reviews.total_reviews > 0 ? Number(((reviews.ai_false_positives / reviews.total_reviews) * 100).toFixed(1)) : 0;
  const ocrAccuracyEstimate = totalRuns > 0 ? Number((100 - (runs.low_conf_runs / totalRuns) * 100).toFixed(1)) : 100;

  return {
    summary: {
      totalOrders,
      importOrders: orders.import_orders || 0,
      exportOrders: orders.export_orders || 0,
      validOrders: orders.valid_orders || 0,
      invalidOrders: orders.invalid_orders || 0,
      pendingReviewOrders: orders.pending_review_orders || 0,
      fraudOrders: orders.fraud_orders || 0,
      totalRuns,
      avgCheckDurationMs: runs.avg_duration_ms || 0,
      ocrAccuracyRate: ocrAccuracyEstimate,
      manualReviewRate,
      aiFalsePositiveRate: falsePositiveRate,
      retrainQueueCount: reviews.ai_false_positives || 0,
    },
    errorsByCode: byCodeRes.rows,
  };
}

/**
 * Tự kiểm tra lại khi dữ liệu gốc thay đổi (ví dụ e-D/O được gia hạn, hải quan thông quan, hold được gỡ).
 */
async function triggerAutoRecheckForOrder(orderId, { overrideLookups = null } = {}) {
  const orderRes = await pool.query(`SELECT * FROM eport_doc_orders WHERE id = $1 LIMIT 1`, [orderId]);
  const order = orderRes.rows[0];
  if (!order) return null;
  if (![OrderDocStatus.DOC_INVALID, OrderDocStatus.DOC_VALID].includes(order.status)) {
    return null;
  }

  assertValidDocTransition(order.status, OrderDocStatus.DOC_CHECKING);
  await pool.query(
    `UPDATE eport_doc_orders SET status = 'DOC_CHECKING', version = version + 1, updated_at = NOW() WHERE id = $1`,
    [orderId]
  );

  const runIns = await pool.query(
    `INSERT INTO eport_document_check_runs (order_id, trigger) VALUES ($1, 'AUTO_RECHECK') RETURNING id`,
    [orderId]
  );
  return executeCheckRun(orderId, runIns.rows[0].id, { overrideLookups });
}

module.exports = {
  getActiveRuleConfig,
  getRequiredDocuments,
  createOrGetOrder,
  uploadOrderDocument,
  removeOrderDocument,
  submitDocumentsForCheck,
  executeCheckRun,
  getLatestDocumentCheck,
  assertOrderDocsValidForPayment,
  listStaffReviewQueue,
  claimOrderForReview,
  submitStaffDecision,
  getProtectedDocumentFile,
  listAllDocRequirements,
  updateDocRequirement,
  updateDocRuleConfig,
  listErrorCatalog,
  updateErrorCatalogItem,
  getDocCheckStats,
  triggerAutoRecheckForOrder,
  isStaffUser,
  isSupervisorUser,
};
