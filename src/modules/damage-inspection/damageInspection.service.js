'use strict';

/**
 * Service nghiệp vụ chính cho chức năng "AI kiểm tra hư hỏng container khi quét tại cổng" (NexusPort).
 * Đảm bảo:
 * - Idempotent theo gateTransactionId (camera gửi trùng không tạo phiếu trùng).
 * - Ảnh gốc và kết quả AI gốc bất biến; mọi thay đổi mức độ ghi vào damage_verification_logs (append-only).
 * - AI chỉ tự cho qua mức 0–2; mọi ca mức 3 hoặc nghi ngờ nặng giữ barrier chờ giám sát xác minh.
 * - Tích hợp yard_incident_reports, notifications, Socket.IO realtime và gợi ý container thay thế khi Gate-Out.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const socketConfig = require('../../config/socket');
const { DamageDetectionClient } = require('./damageDetection.client');
const {
  SEVERITY_LABELS,
  DISPOSITION_TYPES,
  DEFAULT_SEVERITY_CONFIG,
} = require('./damage.constants');
const {
  validateIso6346,
  normalizeConfig,
  evaluateSeverity,
  assertValidTransition,
  markPreExistingFindings,
} = require('./severity.engine');

const aiClient = new DamageDetectionClient();

function emitRealtime(eventName, payload) {
  try {
    const io = typeof socketConfig.getIO === 'function' ? socketConfig.getIO() : null;
    if (io) {
      io.emit(eventName, { ...payload, emittedAt: new Date().toISOString() });
    }
  } catch (err) {
    console.warn(`[DamageInspection] Socket emit ${eventName} failed:`, err.message);
  }
}

function generateReportCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `DR-${y}${m}${d}-${suffix}`;
}

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

function isAdminRole(role) {
  const r = normalizeRole(role);
  return r === 'administrator' || r === 'admin';
}

function isGateOrStaffRole(role) {
  const r = normalizeRole(role);
  return ['gate officer', 'gate', 'dispatcher', 'operator', 'yard operator', 'yard staff', 'yard', 'administrator', 'admin'].includes(r);
}

function isShippingLineRole(role) {
  const r = normalizeRole(role);
  return r === 'shipping line' || r === 'shipping';
}

function isDriverOrCarrierRole(role) {
  const r = normalizeRole(role);
  return ['driver', 'transport company', 'carrier', 'carrier staff'].includes(r);
}

async function resolveUserShippingLineId(user) {
  if (!user) return null;
  if (user.shippingLineId || user.shipping_line_id) {
    return user.shippingLineId || user.shipping_line_id;
  }
  const rows = await sequelize.query(
    `SELECT shipping_line_id FROM users WHERE id = :uid LIMIT 1`,
    { replacements: { uid: user.id }, type: QueryTypes.SELECT }
  ).catch(() => []);
  return rows[0]?.shipping_line_id || null;
}

/**
 * Lấy cấu hình ngưỡng cho hãng tàu (ghi đè mặc định toàn cảng nếu có).
 */
async function getEffectiveSeverityConfig(shippingLineId = null) {
  const rows = await sequelize.query(
    `SELECT * FROM severity_rule_configs
     WHERE shipping_line_id = :sid OR shipping_line_id IS NULL
     ORDER BY CASE WHEN shipping_line_id IS NOT NULL THEN 0 ELSE 1 END
     LIMIT 1`,
    { replacements: { sid: shippingLineId || null }, type: QueryTypes.SELECT }
  ).catch(() => []);
  return normalizeConfig(rows[0] || DEFAULT_SEVERITY_CONFIG);
}

async function appendVerificationLog({
  damageReportId,
  actorId = null,
  actorName = 'Hệ thống',
  action,
  fromStatus = null,
  toStatus = null,
  fromSeverity = null,
  toSeverity = null,
  reason = null,
  attachmentUrls = [],
}, transaction = null) {
  await sequelize.query(
    `INSERT INTO damage_verification_logs
       (damage_report_id, actor_id, actor_name, action, from_status, to_status, from_severity, to_severity, reason, attachment_urls)
     VALUES
       (:reportId, :actorId, :actorName, :action, :fromStatus, :toStatus, :fromSeverity, :toSeverity, :reason, :attachments::jsonb)`,
    {
      replacements: {
        reportId: damageReportId,
        actorId,
        actorName,
        action,
        fromStatus,
        toStatus,
        fromSeverity,
        toSeverity,
        reason,
        attachments: JSON.stringify(Array.isArray(attachmentUrls) ? attachmentUrls : []),
      },
      transaction,
    }
  );
}

async function createNotificationSafe({ userId = null, title, message, channel = 'app' }) {
  try {
    if (!userId) return;
    await sequelize.query(
      `INSERT INTO notifications (receiver_user_id, channel, title, message, is_read, sent_at, created_at)
       VALUES (:uid, :channel, :title, :message, FALSE, NOW(), NOW())`,
      { replacements: { uid: userId, channel, title, message } }
    );
  } catch (err) {
    console.warn('[DamageInspection] createNotificationSafe warning:', err.message);
  }
}

async function notifyShippingLineUsers(shippingLineId, { title, message }) {
  if (!shippingLineId) return;
  try {
    const users = await sequelize.query(
      `SELECT id FROM users WHERE shipping_line_id = :sid AND is_active = TRUE`,
      { replacements: { sid: shippingLineId }, type: QueryTypes.SELECT }
    );
    for (const u of users) {
      await createNotificationSafe({ userId: u.id, title, message, channel: 'app' });
    }
  } catch { /* ignore */ }
}

/**
 * Bước 1–7 của luồng xử lý quét container tại cổng (Idempotent theo gateTransactionId).
 */
async function processGateScan(payload = {}, actor = null) {
  const {
    gateTransactionId = null,
    laneCode = 'GATE-01',
    direction = 'IN',
    containerNo: rawContainerNo = '',
    isoType = null,
    sealNo = null,
    truckPlate = null,
    driverId = null,
    shippingLineId: rawShippingLineId = null,
    isDangerous = false,
    images = [],
    mockScenario = null,
    sourceModule = 'GATE_SCAN',
  } = payload;

  const containerNo = String(rawContainerNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!containerNo) {
    const err = new Error('Thiếu mã container (containerNo).');
    err.statusCode = 400;
    throw err;
  }

  // Idempotency theo gateTransactionId: nếu camera gửi trùng thì trả về phiếu đã lập
  if (gateTransactionId) {
    const existing = await sequelize.query(
      `SELECT id FROM damage_reports WHERE gate_transaction_id = :txId LIMIT 1`,
      { replacements: { txId: gateTransactionId }, type: QueryTypes.SELECT }
    );
    if (existing[0]) {
      const detail = await getDamageReportDetail(existing[0].id, actor || { role: 'Administrator' });
      return { idempotentHit: true, ...detail };
    }
  }

  // Tra thông tin container & shipping_line_id thực tế từ DB nếu chưa truyền
  const contRows = await sequelize.query(
    `SELECT id, shipping_line_id, iso_size_type, is_dangerous FROM containers WHERE UPPER(TRIM(container_no)) = :cno LIMIT 1`,
    { replacements: { cno: containerNo }, type: QueryTypes.SELECT }
  ).catch(() => []);
  const contRec = contRows[0] || null;
  const shippingLineId = rawShippingLineId || contRec?.shipping_line_id || null;
  const resolvedIsoType = isoType || contRec?.iso_size_type || null;
  const isDg = Boolean(isDangerous || contRec?.is_dangerous);

  // Kiểm tra ISO 6346 check digit
  const isoCheck = validateIso6346(containerNo);

  // Lấy cấu hình ngưỡng của hãng tàu (hoặc mặc định toàn cảng)
  const config = await getEffectiveSeverityConfig(shippingLineId);

  // Gọi AI nội bộ (timeout 5s, hoặc mock nếu bật AI_DAMAGE_MOCK=true / truyền mockScenario)
  const aiRes = await aiClient.detect({
    gateTransactionId,
    images,
    mockScenario,
  });

  // Kiểm tra chất lượng ảnh từ AI response
  const badQualityImages = (aiRes.images || []).filter((img) => img.qualityOk === false);
  const needsRescan = aiRes.ok && badQualityImages.length > 0 && Number(payload.attemptNo || 1) <= config.maxRescanAttempts;
  const manualInspection =
    !aiRes.ok ||
    (badQualityImages.length > 0 && Number(payload.attemptNo || 1) > config.maxRescanAttempts) ||
    !isoCheck.valid;

  if (needsRescan) {
    emitRealtime('gate.lane_status_changed', {
      laneCode,
      gateTransactionId,
      containerNo,
      action: 'RESCAN_REQUIRED',
      qualityIssues: badQualityImages,
    });
    return {
      action: 'RESCAN_REQUIRED',
      gateTransactionId,
      containerNo,
      isoCheck,
      qualityIssues: badQualityImages,
      message: 'Ảnh chụp không đạt chất lượng (mờ / thiếu sáng / che khuất). Yêu cầu quét lại 1 lần.',
    };
  }

  // Lấy vết của lần quét gần nhất trước đó để đánh dấu isPreExisting (IoU >= 0.5)
  const prevFindings = await sequelize.query(
    `SELECT df.face, df.component, df.damage_type, df.bbox
     FROM damage_findings df
     JOIN damage_reports dr ON dr.id = df.damage_report_id
     WHERE dr.container_no = :cno
     ORDER BY dr.created_at DESC
     LIMIT 30`,
    { replacements: { cno: containerNo }, type: QueryTypes.SELECT }
  ).catch(() => []);

  const taggedFindings = markPreExistingFindings(
    aiRes.findings || [],
    prevFindings,
    config.preExistingIouThreshold
  );

  // Chạy hàm thuần evaluateSeverity
  const evaluation = evaluateSeverity(taggedFindings, config);

  // Nếu container hàng nguy hiểm (DG) có vết mức >= 2 -> nâng khẩn lên mức 3 & gắn cờ HSE
  const isDgEmergency = isDg && evaluation.level >= 2;
  const overallSeverity = isDgEmergency ? 3 : evaluation.level;
  const isSuspected = evaluation.isSuspected;
  const triggeredRules = isDgEmergency
    ? [...evaluation.triggeredRules, 'DG_CONTAINER_EMERGENCY_ESCALATION']
    : evaluation.triggeredRules;

  // Xác định trạng thái ban đầu & hành động barrier tại cổng
  let reportStatus = 'CLOSED';
  let gateAction = SEVERITY_LABELS[overallSeverity]?.gateAction || 'AUTO_PASS';
  let holdBarrier = false;

  if (overallSeverity === 3 || manualInspection) {
    reportStatus = 'PENDING_VERIFICATION';
    gateAction = manualInspection && overallSeverity < 3 ? 'MANUAL_INSPECTION' : 'HOLD_FOR_VERIFICATION';
    holdBarrier = true;
  }

  const slaVerifyDueAt = holdBarrier
    ? new Date(Date.now() + config.slaVerifyMinutes * 60 * 1000).toISOString()
    : null;

  const code = generateReportCode();

  // Lưu toàn bộ vào DB trong 1 transaction
  const reportId = await sequelize.transaction(async (t) => {
    const [inserted] = await sequelize.query(
      `INSERT INTO damage_reports (
         code, gate_transaction_id, container_no, iso_type, lane_code, direction,
         truck_plate, driver_id, shipping_line_id,
         overall_severity, ai_severity, is_suspected, triggered_rules, model_version,
         status, manual_inspection, is_dg_emergency, sla_verify_due_at, source_module,
         closed_at, created_at, updated_at
       ) VALUES (
         :code, :txId, :cno, :isoType, :laneCode, :direction,
         :truckPlate, :driverId, :shippingLineId,
         :overallSeverity, :aiSeverity, :isSuspected, :triggeredRules::jsonb, :modelVersion,
         :status, :manualInspection, :isDgEmergency, :slaVerifyDueAt, :sourceModule,
         :closedAt, NOW(), NOW()
       ) RETURNING id`,
      {
        replacements: {
          code,
          txId: gateTransactionId || null,
          cno: containerNo,
          isoType: resolvedIsoType,
          laneCode,
          direction: String(direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN',
          truckPlate,
          driverId: driverId || null,
          shippingLineId,
          overallSeverity,
          aiSeverity: evaluation.level,
          isSuspected,
          triggeredRules: JSON.stringify(triggeredRules),
          modelVersion: aiRes.modelVersion || 'yolov8n-container-damage-v1',
          status: reportStatus,
          manualInspection,
          isDgEmergency,
          slaVerifyDueAt,
          sourceModule,
          closedAt: reportStatus === 'CLOSED' ? new Date().toISOString() : null,
        },
        transaction: t,
      }
    );
    const newReportId = inserted[0].id;

    // Lưu ảnh quét 6 mặt (nếu có gateTransactionId)
    const imageIdByFace = new Map();
    if (gateTransactionId && Array.isArray(images)) {
      for (const img of images) {
        const face = String(img.face || 'LEFT').toUpperCase();
        const qInfo = (aiRes.images || []).find((x) => String(x.face || '').toUpperCase() === face);
        const [imgRow] = await sequelize.query(
          `INSERT INTO gate_scan_images (gate_transaction_id, face, image_url, quality_ok, quality_issue, attempt_no)
           VALUES (:txId, :face, :url, :qOk, :qIssue, :attemptNo)
           RETURNING id`,
          {
            replacements: {
              txId: gateTransactionId,
              face,
              url: img.imageUrl || '',
              qOk: qInfo ? Boolean(qInfo.qualityOk) : true,
              qIssue: qInfo?.qualityIssue || null,
              attemptNo: Number(payload.attemptNo || 1),
            },
            transaction: t,
          }
        );
        imageIdByFace.set(face, imgRow[0].id);
      }
    }

    // Lưu tất cả vết hư hỏng (kể cả vết confidence thấp < 0.60 nhưng gắn is_ignored_low_conf = true)
    for (const f of evaluation.evaluatedFindings) {
      const face = String(f.face || 'LEFT').toUpperCase();
      await sequelize.query(
        `INSERT INTO damage_findings (
           gate_transaction_id, damage_report_id, scan_image_id,
           damage_type, face, component, bbox,
           estimated_size_mm, estimated_depth_mm, area_ratio,
           confidence, severity, is_suspected, is_pre_existing, is_ignored_low_conf, source
         ) VALUES (
           :txId, :reportId, :imgId,
           :damageType, :face, :component, :bbox::jsonb,
           :sizeMm, :depthMm, :areaRatio,
           :confidence, :severity, :isSuspected, :isPreExisting, :isIgnored, 'AI'
         )`,
        {
          replacements: {
            txId: gateTransactionId || null,
            reportId: newReportId,
            imgId: imageIdByFace.get(face) || null,
            damageType: f.damageType,
            face,
            component: f.component || 'OTHER',
            bbox: f.bbox ? JSON.stringify(f.bbox) : null,
            sizeMm: f.estimatedSizeMm ?? null,
            depthMm: f.estimatedDepthMm ?? null,
            areaRatio: f.areaRatio ?? null,
            confidence: f.confidence ?? 0,
            severity: f.severity ?? 0,
            isSuspected: Boolean(f.isSuspected),
            isPreExisting: Boolean(f.isPreExisting),
            isIgnored: Boolean(f.isIgnoredLowConf),
          },
          transaction: t,
        }
      );
    }

    await appendVerificationLog({
      damageReportId: newReportId,
      actorId: actor?.id || null,
      actorName: actor?.fullName || actor?.username || 'AI Gate Scanner',
      action: manualInspection ? 'FALLBACK_MANUAL_INSPECTION' : 'AI_SCAN_COMPLETED',
      fromStatus: 'NEW',
      toStatus: reportStatus,
      fromSeverity: 0,
      toSeverity: overallSeverity,
      reason: manualInspection
        ? (aiRes.error || (!isoCheck.valid ? isoCheck.reason : 'Chuyển kiểm tra thủ công do chất lượng ảnh'))
        : `AI (${aiRes.modelVersion}) chấm mức ${overallSeverity}${isSuspected ? ' (Nghi ngờ)' : ''}`,
    }, t);

    return newReportId;
  });

  // Phát sự kiện realtime & thông báo theo nhánh mức độ
  if (holdBarrier) {
    emitRealtime('damage.severe_detected', {
      reportId,
      code,
      gateTransactionId,
      laneCode,
      containerNo,
      overallSeverity,
      isSuspected,
      manualInspection,
      isDgEmergency,
      triggeredRules,
      slaVerifyDueAt,
    });
  } else if (overallSeverity === 2 && shippingLineId) {
    // Mức 2: cho qua có điều kiện, gửi thông báo không khẩn cho hãng tàu
    await notifyShippingLineUsers(shippingLineId, {
      title: `Thông báo hư hỏng mức 2 — Container ${containerNo}`,
      message: `Phiếu ${code}: AI phát hiện hư hỏng mức trung bình tại làn ${laneCode}. Container đã cho qua có điều kiện và ghi nhận EIR.`,
    });
  }

  emitRealtime('gate.lane_status_changed', {
    laneCode,
    gateTransactionId,
    containerNo,
    reportId,
    code,
    overallSeverity,
    gateAction,
    holdBarrier,
  });

  const detail = await getDamageReportDetail(reportId, actor || { role: 'Administrator' });
  return {
    idempotentHit: false,
    gateAction,
    holdBarrier,
    isoCheck,
    aiLatencyMs: aiRes.latencyMs,
    ...detail,
  };
}

/**
 * Giám sát cổng xác minh ca nặng / nghi ngờ nặng (CONFIRMED / DOWNGRADED / UPGRADED).
 * Hạ mức BẮT BUỘC nhập lý do -> đưa vào hàng đợi retrainQueue.
 */
async function verifyDamageReport(reportId, payload = {}, actor) {
  const result = String(payload.result || '').toUpperCase();
  const reason = String(payload.reason || '').trim();
  const attachmentUrls = Array.isArray(payload.attachmentUrls) ? payload.attachmentUrls : [];

  if (!['CONFIRMED', 'DOWNGRADED', 'UPGRADED'].includes(result)) {
    const err = new Error('Kết quả xác minh phải là CONFIRMED, DOWNGRADED hoặc UPGRADED.');
    err.statusCode = 400;
    throw err;
  }
  if (result === 'DOWNGRADED' && reason.length < 5) {
    const err = new Error('Bắt buộc nhập lý do (tối thiểu 5 ký tự) khi hạ mức hư hỏng.');
    err.statusCode = 400;
    throw err;
  }

  const rows = await sequelize.query(
    `SELECT * FROM damage_reports WHERE id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }

  const config = await getEffectiveSeverityConfig(report.shipping_line_id);
  let targetStatus;
  let newSeverity = report.overall_severity;
  let inRetrainQueue = report.in_retrain_queue;
  let incidentId = report.incident_id;
  let slaLineDueAt = report.sla_line_due_at;

  if (result === 'DOWNGRADED') {
    assertValidTransition(report.status, 'DOWNGRADED');
    targetStatus = 'CLOSED'; // DOWNGRADED -> CLOSED (cho xe qua)
    newSeverity = Number.isInteger(payload.targetSeverity) ? Math.min(2, Math.max(0, payload.targetSeverity)) : 1;
    inRetrainQueue = true;
  } else {
    // CONFIRMED hoặc UPGRADED -> CONFIRMED_SEVERE -> AWAITING_LINE_DECISION
    assertValidTransition(report.status, 'CONFIRMED_SEVERE');
    targetStatus = 'AWAITING_LINE_DECISION';
    newSeverity = 3;
    slaLineDueAt = new Date(Date.now() + config.slaLineMinutes * 60 * 1000).toISOString();

    // Tự động ghi nhận sự cố vào module yard_incident_reports có sẵn
    if (!incidentId) {
      const incCode = `INC-DR-${report.code.slice(-6)}`;
      const [incRows] = await sequelize.query(
        `INSERT INTO yard_incident_reports
           (code, incident_type, severity, location, container_no, description, status, reported_by, reported_by_name, reported_at, details)
         VALUES
           (:code, :type, 'HIGH', :loc, :cno, :desc, 'OPEN', :uid, :uname, NOW(), :details::jsonb)
         RETURNING id`,
        {
          replacements: {
            code: incCode,
            type: report.is_dg_emergency ? 'Khẩn cấp HSE: Container DG hư hỏng nặng' : 'Hư hỏng container nặng tại cổng (AI)',
            loc: report.lane_code || 'Cổng kiểm soát',
            cno: report.container_no,
            desc: reason || `Giám sát xác nhận container ${report.container_no} hư hỏng mức 3 (Phiếu ${report.code}).`,
            uid: actor?.id || null,
            uname: actor?.fullName || actor?.username || 'Giám sát cổng',
            details: JSON.stringify({
              kind: 'GATE_AI_DAMAGE_REPORT',
              damageReportId: report.id,
              damageReportCode: report.code,
              overallSeverity: 3,
              triggeredRules: report.triggered_rules || [],
            }),
          },
        }
      );
      incidentId = incRows[0]?.id || null;
    }
  }

  await sequelize.transaction(async (t) => {
    await sequelize.query(
      `UPDATE damage_reports
       SET status = :status,
           overall_severity = :severity,
           verified_by = :uid,
           verified_at = NOW(),
           verification_result = :result,
           verification_note = :reason,
           in_retrain_queue = :retrain,
           incident_id = :incidentId,
           sla_line_due_at = :slaLineDueAt,
           closed_at = CASE WHEN :status = 'CLOSED' THEN NOW() ELSE closed_at END,
           updated_at = NOW()
       WHERE id = :id`,
      {
        replacements: {
          id: report.id,
          status: targetStatus,
          severity: newSeverity,
          uid: actor?.id || null,
          result,
          reason: reason || null,
          retrain: inRetrainQueue,
          incidentId,
          slaLineDueAt,
        },
        transaction: t,
      }
    );

    if (result === 'DOWNGRADED') {
      await appendVerificationLog({
        damageReportId: report.id,
        actorId: actor?.id || null,
        actorName: actor?.fullName || actor?.username || 'Giám sát cổng',
        action: 'VERIFY_DOWNGRADED',
        fromStatus: report.status,
        toStatus: 'CLOSED',
        fromSeverity: report.overall_severity,
        toSeverity: newSeverity,
        reason,
        attachmentUrls,
      }, t);
    } else {
      await appendVerificationLog({
        damageReportId: report.id,
        actorId: actor?.id || null,
        actorName: actor?.fullName || actor?.username || 'Giám sát cổng',
        action: result === 'UPGRADED' ? 'VERIFY_UPGRADED' : 'VERIFY_CONFIRMED_SEVERE',
        fromStatus: report.status,
        toStatus: targetStatus,
        fromSeverity: report.overall_severity,
        toSeverity: 3,
        reason: reason || 'Xác nhận hư hỏng nặng mức 3, chuyển hãng tàu quyết định xử lý.',
        attachmentUrls,
      }, t);
    }
  });

  if (result !== 'DOWNGRADED' && report.shipping_line_id) {
    await notifyShippingLineUsers(report.shipping_line_id, {
      title: `[KHẨN] Container ${report.container_no} hư hỏng nặng (${report.code})`,
      message: `Giám sát cổng đã xác nhận hư hỏng mức 3 cho container ${report.container_no}. Vui lòng vào hệ thống quyết định hướng xử lý (Cách ly / M&R / Từ chối / Đổi cont).`,
    });
  }

  emitRealtime('damage.report_status_changed', {
    reportId: report.id,
    code: report.code,
    containerNo: report.container_no,
    fromStatus: report.status,
    toStatus: targetStatus,
    overallSeverity: newSeverity,
    verificationResult: result,
  });

  emitRealtime('gate.lane_status_changed', {
    laneCode: report.lane_code,
    containerNo: report.container_no,
    reportId: report.id,
    gateAction: result === 'DOWNGRADED' ? 'RELEASE_BARRIER' : 'ROUTE_TO_QUARANTINE',
    holdBarrier: result !== 'DOWNGRADED',
  });

  return getDamageReportDetail(report.id, actor);
}

/**
 * Thêm vết hư hỏng thủ công (source = MANUAL). Nếu vết nặng mà AI trước đó chấm < 3 -> gắn cờ ai_missed = true.
 */
async function addManualFinding(reportId, payload = {}, actor) {
  const rows = await sequelize.query(
    `SELECT * FROM damage_reports WHERE id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }

  const config = await getEffectiveSeverityConfig(report.shipping_line_id);
  const newFinding = {
    damageType: String(payload.damageType || 'DENT').toUpperCase(),
    face: String(payload.face || 'LEFT').toUpperCase(),
    component: String(payload.component || 'SIDE_PANEL').toUpperCase(),
    bbox: payload.bbox || null,
    estimatedSizeMm: payload.estimatedSizeMm ?? null,
    estimatedDepthMm: payload.estimatedDepthMm ?? null,
    areaRatio: payload.areaRatio ?? null,
    confidence: 1.0,
    severity: payload.severity ?? undefined,
    source: 'MANUAL',
  };

  const existingFindings = await sequelize.query(
    `SELECT damage_type AS "damageType", face, component, bbox,
            estimated_size_mm AS "estimatedSizeMm", estimated_depth_mm AS "estimatedDepthMm",
            area_ratio AS "areaRatio", confidence, severity, source
     FROM damage_findings WHERE damage_report_id = :id`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );

  const evalResult = evaluateSeverity([...existingFindings, newFinding], config);
  const lastEvaluated = evalResult.evaluatedFindings[evalResult.evaluatedFindings.length - 1];
  const aiMissed = report.ai_severity < 3 && evalResult.level === 3;

  await sequelize.transaction(async (t) => {
    await sequelize.query(
      `INSERT INTO damage_findings (
         gate_transaction_id, damage_report_id, damage_type, face, component, bbox,
         estimated_size_mm, estimated_depth_mm, area_ratio, confidence, severity,
         is_suspected, is_pre_existing, is_ignored_low_conf, source, created_by
       ) VALUES (
         :txId, :reportId, :damageType, :face, :component, :bbox::jsonb,
         :sizeMm, :depthMm, :areaRatio, 1.0, :severity,
         FALSE, FALSE, FALSE, 'MANUAL', :uid
       )`,
      {
        replacements: {
          txId: report.gate_transaction_id || null,
          reportId,
          damageType: newFinding.damageType,
          face: newFinding.face,
          component: newFinding.component,
          bbox: newFinding.bbox ? JSON.stringify(newFinding.bbox) : null,
          sizeMm: newFinding.estimatedSizeMm,
          depthMm: newFinding.estimatedDepthMm,
          areaRatio: newFinding.areaRatio,
          severity: lastEvaluated.severity,
          uid: actor?.id || null,
        },
        transaction: t,
      }
    );

    await sequelize.query(
      `UPDATE damage_reports
       SET overall_severity = GREATEST(overall_severity, :level),
           triggered_rules = :rules::jsonb,
           ai_missed = ai_missed OR :aiMissed,
           in_retrain_queue = in_retrain_queue OR :aiMissed,
           updated_at = NOW()
       WHERE id = :id`,
      {
        replacements: {
          id: reportId,
          level: evalResult.level,
          rules: JSON.stringify(evalResult.triggeredRules),
          aiMissed,
        },
        transaction: t,
      }
    );

    await appendVerificationLog({
      damageReportId: reportId,
      actorId: actor?.id || null,
      actorName: actor?.fullName || actor?.username || 'Giám sát cổng',
      action: aiMissed ? 'ADD_MANUAL_FINDING_AI_MISSED' : 'ADD_MANUAL_FINDING',
      fromStatus: report.status,
      toStatus: report.status,
      fromSeverity: report.overall_severity,
      toSeverity: Math.max(report.overall_severity, evalResult.level),
      reason: payload.note || `Bổ sung vết thủ công: ${newFinding.damageType} tại ${newFinding.face}/${newFinding.component}`,
    }, t);
  });

  return getDamageReportDetail(reportId, actor);
}

/**
 * Hãng tàu quyết định xử lý (QUARANTINE, SEND_TO_MR, REJECT, SWAP_CONTAINER, WRITE_OFF).
 */
async function applyShippingLineDisposition(reportId, payload = {}, actor) {
  const disposition = String(payload.disposition || '').toUpperCase();
  const note = String(payload.note || '').trim();
  if (!DISPOSITION_TYPES.includes(disposition)) {
    const err = new Error(`Quyết định xử lý không hợp lệ. Chọn một trong: ${DISPOSITION_TYPES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const rows = await sequelize.query(
    `SELECT * FROM damage_reports WHERE id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }

  // Kiểm tra quyền hãng tàu chỉ xử lý container thuộc hãng tàu mình
  if (isShippingLineRole(actor?.role)) {
    const userLineId = await resolveUserShippingLineId(actor);
    if (!userLineId || String(userLineId) !== String(report.shipping_line_id)) {
      const err = new Error('Bạn không có quyền quyết định xử lý phiếu của hãng tàu khác.');
      err.statusCode = 403;
      throw err;
    }
  }

  const nextStatusMap = {
    QUARANTINE: 'UNDER_REPAIR',
    SEND_TO_MR: 'UNDER_REPAIR',
    REJECT: 'REJECTED',
    SWAP_CONTAINER: 'RESOLVED',
    WRITE_OFF: 'CLOSED',
  };
  const nextStatus = nextStatusMap[disposition];
  assertValidTransition(report.status, nextStatus);

  await sequelize.transaction(async (t) => {
    await sequelize.query(
      `UPDATE damage_reports
       SET disposition = :disposition,
           disposition_by = :uid,
           disposition_at = NOW(),
           disposition_note = :note,
           status = :nextStatus,
           closed_at = CASE WHEN :nextStatus = 'CLOSED' THEN NOW() ELSE closed_at END,
           updated_at = NOW()
       WHERE id = :id`,
      {
        replacements: {
          id: report.id,
          disposition,
          uid: actor?.id || null,
          note: note || null,
          nextStatus,
        },
        transaction: t,
      }
    );

    await appendVerificationLog({
      damageReportId: report.id,
      actorId: actor?.id || null,
      actorName: actor?.fullName || actor?.username || 'Hãng tàu',
      action: `DISPOSITION_${disposition}`,
      fromStatus: report.status,
      toStatus: nextStatus,
      fromSeverity: report.overall_severity,
      toSeverity: report.overall_severity,
      reason: note || `Hãng tàu chọn phương án: ${disposition}`,
    }, t);
  });

  emitRealtime('damage.report_status_changed', {
    reportId: report.id,
    code: report.code,
    containerNo: report.container_no,
    fromStatus: report.status,
    toStatus: nextStatus,
    disposition,
  });

  return getDamageReportDetail(report.id, actor);
}

/**
 * Tài xế / Nhà xe phản đối kết quả (chuyển sang DISPUTED, lưu previous_status).
 */
async function disputeDamageReport(reportId, payload = {}, actor) {
  const reason = String(payload.reason || '').trim();
  if (reason.length < 5) {
    const err = new Error('Vui lòng nhập lý do phản đối (tối thiểu 5 ký tự).');
    err.statusCode = 400;
    throw err;
  }

  const rows = await sequelize.query(
    `SELECT * FROM damage_reports WHERE id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }
  assertValidTransition(report.status, 'DISPUTED');

  await sequelize.transaction(async (t) => {
    await sequelize.query(
      `UPDATE damage_reports
       SET previous_status = status,
           status = 'DISPUTED',
           is_disputed = TRUE,
           dispute_note = :reason,
           updated_at = NOW()
       WHERE id = :id`,
      { replacements: { id: report.id, reason }, transaction: t }
    );
    await appendVerificationLog({
      damageReportId: report.id,
      actorId: actor?.id || null,
      actorName: actor?.fullName || actor?.username || 'Tài xế / Nhà xe',
      action: 'DISPUTED',
      fromStatus: report.status,
      toStatus: 'DISPUTED',
      fromSeverity: report.overall_severity,
      toSeverity: report.overall_severity,
      reason,
    }, t);
  });

  emitRealtime('damage.report_status_changed', {
    reportId: report.id,
    code: report.code,
    containerNo: report.container_no,
    fromStatus: report.status,
    toStatus: 'DISPUTED',
  });

  return getDamageReportDetail(report.id, actor);
}

/**
 * Tài xế xác nhận đã xem kết quả & ký EIR điện tử.
 */
async function recordDriverAck(reportId, actor) {
  const rows = await sequelize.query(
    `SELECT * FROM damage_reports WHERE id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }

  await sequelize.transaction(async (t) => {
    await sequelize.query(
      `UPDATE damage_reports SET driver_ack_at = NOW(), driver_ack_by = :uid, updated_at = NOW() WHERE id = :id`,
      { replacements: { id: report.id, uid: actor?.id || null }, transaction: t }
    );
    await appendVerificationLog({
      damageReportId: report.id,
      actorId: actor?.id || null,
      actorName: actor?.fullName || actor?.username || 'Tài xế',
      action: 'DRIVER_ACK_EIR',
      fromStatus: report.status,
      toStatus: report.status,
      fromSeverity: report.overall_severity,
      toSeverity: report.overall_severity,
      reason: 'Tài xế xác nhận đã xem biên bản kiểm tra và ký EIR điện tử.',
    }, t);
  });

  return getDamageReportDetail(report.id, actor);
}

/**
 * Gợi ý container thay thế khi Gate-Out gặp container hư hỏng nặng (cùng hãng tàu, cùng ISO type, đang rảnh trong bãi).
 */
async function getReplacementContainerSuggestions(report) {
  if (!report || report.direction !== 'OUT' || report.overall_severity < 3) return [];
  const rows = await sequelize.query(
    `SELECT c.id, c.container_no AS "containerNo", c.iso_size_type AS "isoType", c.status
     FROM containers c
     WHERE c.status = 'in_yard'
       AND c.container_no <> :cno
       AND (:sid::uuid IS NULL OR c.shipping_line_id = :sid::uuid)
       AND (:iso::text IS NULL OR c.iso_size_type = :iso::text)
       AND NOT EXISTS (
         SELECT 1 FROM damage_reports dr
         WHERE dr.container_no = c.container_no AND dr.status <> 'CLOSED'
       )
     ORDER BY c.updated_at DESC
     LIMIT 5`,
    {
      replacements: {
        cno: report.container_no,
        sid: report.shipping_line_id || null,
        iso: report.iso_type || null,
      },
      type: QueryTypes.SELECT,
    }
  ).catch(() => []);
  return rows;
}

/**
 * Danh sách DamageReport có phân quyền chặt theo role.
 */
async function listDamageReports(filters = {}, user = {}) {
  const where = [];
  const repl = {};

  if (isShippingLineRole(user.role)) {
    const sid = await resolveUserShippingLineId(user);
    if (!sid) return { items: [], total: 0 };
    where.push('dr.shipping_line_id = :userShippingLineId');
    repl.userShippingLineId = sid;
  } else if (normalizeRole(user.role) === 'driver') {
    where.push('dr.driver_id = :userDriverId');
    repl.userDriverId = user.id;
  }

  if (filters.status && filters.status !== 'ALL') {
    where.push('dr.status = :status');
    repl.status = String(filters.status).toUpperCase();
  }
  if (filters.lane) {
    where.push('dr.lane_code = :lane');
    repl.lane = filters.lane;
  }
  if (filters.line && !isShippingLineRole(user.role)) {
    where.push('dr.shipping_line_id = :line');
    repl.line = filters.line;
  }
  if (filters.containerNo) {
    where.push('UPPER(dr.container_no) LIKE :cno');
    repl.cno = `%${String(filters.containerNo).trim().toUpperCase()}%`;
  }
  if (filters.from) {
    where.push('dr.created_at >= :fromDate');
    repl.fromDate = filters.from;
  }
  if (filters.to) {
    where.push('dr.created_at <= :toDate');
    repl.toDate = filters.to;
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(100, Math.max(1, Number(filters.limit || 50)));
  const offset = Math.max(0, Number(filters.offset || 0));

  const items = await sequelize.query(
    `SELECT dr.*,
            COALESCE(sl.full_name, sl.short_name) AS shipping_line_name,
            (SELECT COUNT(*)::int FROM damage_findings df WHERE df.damage_report_id = dr.id AND df.is_ignored_low_conf = FALSE) AS findings_count
     FROM damage_reports dr
     LEFT JOIN shipping_lines sl ON sl.id = dr.shipping_line_id
     ${whereSql}
     ORDER BY dr.created_at DESC
     LIMIT :limit OFFSET :offset`,
    { replacements: { ...repl, limit, offset }, type: QueryTypes.SELECT }
  );

  const countRows = await sequelize.query(
    `SELECT COUNT(*)::int AS total FROM damage_reports dr ${whereSql}`,
    { replacements: repl, type: QueryTypes.SELECT }
  );

  return { items, total: countRows[0]?.total || 0 };
}

/**
 * Chi tiết 1 DamageReport kèm ảnh, danh sách vết, lịch sử xác minh và gợi ý container thay thế.
 */
async function getDamageReportDetail(reportId, user = {}) {
  const rows = await sequelize.query(
    `SELECT dr.*, COALESCE(sl.full_name, sl.short_name) AS shipping_line_name
     FROM damage_reports dr
     LEFT JOIN shipping_lines sl ON sl.id = dr.shipping_line_id
     WHERE dr.id = :id LIMIT 1`,
    { replacements: { id: reportId }, type: QueryTypes.SELECT }
  );
  const report = rows[0];
  if (!report) {
    const err = new Error('Không tìm thấy phiếu báo cáo hư hỏng.');
    err.statusCode = 404;
    throw err;
  }

  // RBAC kiểm tra quyền xem chi tiết
  if (isShippingLineRole(user.role)) {
    const sid = await resolveUserShippingLineId(user);
    if (!sid || String(sid) !== String(report.shipping_line_id)) {
      const err = new Error('Không có quyền xem phiếu hư hỏng của hãng tàu khác.');
      err.statusCode = 403;
      throw err;
    }
  } else if (normalizeRole(user.role) === 'driver' && String(report.driver_id || '') !== String(user.id || '')) {
    const err = new Error('Không có quyền xem phiếu hư hỏng của tài xế khác.');
    err.statusCode = 403;
    throw err;
  }

  const [images, findings, logs, replacementSuggestions] = await Promise.all([
    report.gate_transaction_id
      ? sequelize.query(
          `SELECT id, face, quality_ok, quality_issue, attempt_no, captured_at
           FROM gate_scan_images WHERE gate_transaction_id = :txId ORDER BY captured_at ASC`,
          { replacements: { txId: report.gate_transaction_id }, type: QueryTypes.SELECT }
        )
      : Promise.resolve([]),
    sequelize.query(
      `SELECT * FROM damage_findings WHERE damage_report_id = :id ORDER BY severity DESC, confidence DESC`,
      { replacements: { id: report.id }, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT * FROM damage_verification_logs WHERE damage_report_id = :id ORDER BY created_at ASC`,
      { replacements: { id: report.id }, type: QueryTypes.SELECT }
    ),
    getReplacementContainerSuggestions(report),
  ]);

  // Không lộ đường dẫn raw file — cấp API URL có kiểm tra quyền JWT
  const safeImages = images.map((img) => ({
    ...img,
    protectedUrl: `/api/damage-reports/images/${img.id}`,
  }));

  return {
    report,
    images: safeImages,
    findings,
    verificationLogs: logs,
    replacementSuggestions,
  };
}

async function getContainerDamageHistory(containerNo, user = {}) {
  const clean = String(containerNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const list = await listDamageReports({ containerNo: clean, limit: 30 }, user);
  return list.items;
}

async function getLaneCurrentStatus(laneId) {
  const rows = await sequelize.query(
    `SELECT dr.*, COALESCE(sl.full_name, sl.short_name) AS shipping_line_name
     FROM damage_reports dr
     LEFT JOIN shipping_lines sl ON sl.id = dr.shipping_line_id
     WHERE dr.lane_code = :lane
     ORDER BY dr.created_at DESC
     LIMIT 1`,
    { replacements: { lane: laneId }, type: QueryTypes.SELECT }
  );
  if (!rows[0]) return { laneCode: laneId, activeReport: null };
  const detail = await getDamageReportDetail(rows[0].id, { role: 'Administrator' });
  return { laneCode: laneId, activeReport: detail };
}

/**
 * Danh sách toàn bộ cấu hình ngưỡng + lịch sử thay đổi (Admin).
 */
async function getSeverityRules() {
  const [configs, history] = await Promise.all([
    sequelize.query(
      `SELECT c.*, COALESCE(sl.full_name, sl.short_name, 'Mặc định toàn cảng') AS shipping_line_name
       FROM severity_rule_configs c
       LEFT JOIN shipping_lines sl ON sl.id = c.shipping_line_id
       ORDER BY (c.shipping_line_id IS NOT NULL), shipping_line_name ASC`,
      { type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT h.*, u.full_name AS updated_by_name, COALESCE(sl.full_name, sl.short_name, 'Mặc định toàn cảng') AS shipping_line_name
       FROM severity_rule_config_history h
       LEFT JOIN users u ON u.id = h.updated_by
       LEFT JOIN shipping_lines sl ON sl.id = h.shipping_line_id
       ORDER BY h.created_at DESC
       LIMIT 30`,
      { type: QueryTypes.SELECT }
    ),
  ]);
  return { configs, history };
}

async function upsertSeverityRule(payload = {}, adminUser) {
  const shippingLineId = payload.shippingLineId || null;
  const cfg = normalizeConfig(payload);
  const changeReason = String(payload.changeReason || '').trim() || 'Cập nhật ngưỡng đánh giá hư hỏng';

  return sequelize.transaction(async (t) => {
    const existing = await sequelize.query(
      shippingLineId
        ? `SELECT * FROM severity_rule_configs WHERE shipping_line_id = :sid LIMIT 1`
        : `SELECT * FROM severity_rule_configs WHERE shipping_line_id IS NULL LIMIT 1`,
      { replacements: { sid: shippingLineId }, type: QueryTypes.SELECT, transaction: t }
    );

    let saved;
    if (existing[0]) {
      const nextVersion = Number(existing[0].version || 1) + 1;
      const [rows] = await sequelize.query(
        `UPDATE severity_rule_configs
         SET dent_depth_severe_mm = :dentSevere,
             dent_depth_moderate_mm = :dentMod,
             moderate_area_ratio_severe = :areaSevere,
             moderate_count_severe = :countSevere,
             confidence_auto = :confAuto,
             confidence_review = :confReview,
             max_rescan_attempts = :maxRescan,
             pre_existing_iou_threshold = :iou,
             sla_verify_minutes = :slaVerify,
             sla_line_minutes = :slaLine,
             version = :ver,
             updated_by = :uid,
             updated_at = NOW()
         WHERE id = :id
         RETURNING *`,
        {
          replacements: {
            id: existing[0].id,
            dentSevere: cfg.dentDepthSevereMm,
            dentMod: cfg.dentDepthModerateMm,
            areaSevere: cfg.moderateAreaRatioSevere,
            countSevere: cfg.moderateCountSevere,
            confAuto: cfg.confidenceAuto,
            confReview: cfg.confidenceReview,
            maxRescan: cfg.maxRescanAttempts,
            iou: cfg.preExistingIouThreshold,
            slaVerify: cfg.slaVerifyMinutes,
            slaLine: cfg.slaLineMinutes,
            ver: nextVersion,
            uid: adminUser?.id || null,
          },
          transaction: t,
        }
      );
      saved = rows[0];
    } else {
      const [rows] = await sequelize.query(
        `INSERT INTO severity_rule_configs (
           shipping_line_id, dent_depth_severe_mm, dent_depth_moderate_mm,
           moderate_area_ratio_severe, moderate_count_severe,
           confidence_auto, confidence_review, max_rescan_attempts,
           pre_existing_iou_threshold, sla_verify_minutes, sla_line_minutes,
           version, updated_by
         ) VALUES (
           :sid, :dentSevere, :dentMod, :areaSevere, :countSevere,
           :confAuto, :confReview, :maxRescan, :iou, :slaVerify, :slaLine,
           1, :uid
         ) RETURNING *`,
        {
          replacements: {
            sid: shippingLineId,
            dentSevere: cfg.dentDepthSevereMm,
            dentMod: cfg.dentDepthModerateMm,
            areaSevere: cfg.moderateAreaRatioSevere,
            countSevere: cfg.moderateCountSevere,
            confAuto: cfg.confidenceAuto,
            confReview: cfg.confidenceReview,
            maxRescan: cfg.maxRescanAttempts,
            iou: cfg.preExistingIouThreshold,
            slaVerify: cfg.slaVerifyMinutes,
            slaLine: cfg.slaLineMinutes,
            uid: adminUser?.id || null,
          },
          transaction: t,
        }
      );
      saved = rows[0];
    }

    await sequelize.query(
      `INSERT INTO severity_rule_config_history (config_id, shipping_line_id, version, snapshot, change_reason, updated_by)
       VALUES (:cfgId, :sid, :ver, :snap::jsonb, :reason, :uid)`,
      {
        replacements: {
          cfgId: saved.id,
          sid: shippingLineId,
          ver: saved.version,
          snap: JSON.stringify(cfg),
          reason: changeReason,
          uid: adminUser?.id || null,
        },
        transaction: t,
      }
    );

    return saved;
  });
}

/**
 * Thống kê KPI theo Mục 11: tỉ lệ phát hiện ca nặng, tỉ lệ báo nhầm, thời gian xác minh & phản hồi hãng tàu.
 */
async function getDamageKpis() {
  const [row] = await sequelize.query(
    `SELECT
       COUNT(*)::int AS total_reports,
       COUNT(*) FILTER (WHERE overall_severity = 3)::int AS severe_total,
       COUNT(*) FILTER (WHERE ai_severity = 3)::int AS ai_flagged_severe,
       COUNT(*) FILTER (WHERE verification_result = 'DOWNGRADED')::int AS false_positives,
       COUNT(*) FILTER (WHERE ai_missed = TRUE)::int AS ai_missed_count,
       COUNT(*) FILTER (WHERE status IN ('PENDING_VERIFICATION', 'AWAITING_LINE_DECISION', 'UNDER_REPAIR', 'DISPUTED'))::int AS open_reports,
       ROUND(AVG(EXTRACT(EPOCH FROM (verified_at - created_at)) / 60.0) FILTER (WHERE verified_at IS NOT NULL)::numeric, 2) AS avg_verify_minutes,
       ROUND(AVG(EXTRACT(EPOCH FROM (disposition_at - verified_at)) / 60.0) FILTER (WHERE disposition_at IS NOT NULL AND verified_at IS NOT NULL)::numeric, 2) AS avg_line_response_minutes
     FROM damage_reports`,
    { type: QueryTypes.SELECT }
  );

  const severeTotal = Number(row?.severe_total || 0);
  const aiMissed = Number(row?.ai_missed_count || 0);
  const aiFlagged = Number(row?.ai_flagged_severe || 0);
  const falsePos = Number(row?.false_positives || 0);

  return {
    totalReports: Number(row?.total_reports || 0),
    openReports: Number(row?.open_reports || 0),
    severeTotal,
    severeDetectionRatePct: severeTotal > 0 ? Number((((severeTotal - aiMissed) / severeTotal) * 100).toFixed(1)) : 100,
    falsePositiveRatePct: aiFlagged > 0 ? Number(((falsePos / aiFlagged) * 100).toFixed(1)) : 0,
    avgVerifyMinutes: row?.avg_verify_minutes != null ? Number(row.avg_verify_minutes) : 0,
    avgLineResponseMinutes: row?.avg_line_response_minutes != null ? Number(row.avg_line_response_minutes) : 0,
    targets: {
      severeDetectionRateMinPct: 95,
      falsePositiveRateMaxPct: 15,
      aiLatencyMaxSec: 5,
      verifyMaxMinutes: 5,
    },
  };
}

/**
 * Lấy danh sách container đang có phiếu hư hỏng mở (phục vụ đánh dấu cảnh báo trên Yard Map).
 */
async function getOpenDamagedContainers() {
  const rows = await sequelize.query(
    `SELECT DISTINCT ON (container_no)
       id, code, container_no AS "containerNo", overall_severity AS "overallSeverity",
       status, is_suspected AS "isSuspected", is_dg_emergency AS "isDgEmergency", created_at AS "createdAt"
     FROM damage_reports
     WHERE status <> 'CLOSED' AND overall_severity >= 2
     ORDER BY container_no, created_at DESC`,
    { type: QueryTypes.SELECT }
  );
  return rows;
}

async function getProtectedScanImage(imageId, user) {
  const rows = await sequelize.query(
    `SELECT gsi.id, gsi.image_url, dr.id AS report_id
     FROM gate_scan_images gsi
     LEFT JOIN damage_reports dr ON dr.gate_transaction_id = gsi.gate_transaction_id
     WHERE gsi.id = :id LIMIT 1`,
    { replacements: { id: imageId }, type: QueryTypes.SELECT }
  );
  if (!rows[0]) {
    const err = new Error('Không tìm thấy ảnh quét.');
    err.statusCode = 404;
    throw err;
  }
  if (rows[0].report_id) {
    // Tái sử dụng kiểm tra RBAC của getDamageReportDetail
    await getDamageReportDetail(rows[0].report_id, user);
  }
  return rows[0].image_url;
}

module.exports = {
  isAdminRole,
  isGateOrStaffRole,
  isShippingLineRole,
  isDriverOrCarrierRole,
  getEffectiveSeverityConfig,
  processGateScan,
  verifyDamageReport,
  addManualFinding,
  applyShippingLineDisposition,
  disputeDamageReport,
  recordDriverAck,
  listDamageReports,
  getDamageReportDetail,
  getContainerDamageHistory,
  getLaneCurrentStatus,
  getSeverityRules,
  upsertSeverityRule,
  getDamageKpis,
  getOpenDamagedContainers,
  getProtectedScanImage,
};
