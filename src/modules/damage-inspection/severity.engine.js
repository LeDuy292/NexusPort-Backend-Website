'use strict';

/**
 * Rule Engine thuần (Pure Functions) đánh giá mức độ hư hỏng container (0..3),
 * máy trạng thái DamageReport, đối chiếu vết cũ/mới theo IoU và kiểm tra ISO 6346.
 * Không phụ thuộc DB hay network — dễ unit test 100%.
 */

const {
  STRUCTURAL_COMPONENTS,
  SEVERITY_LEVELS,
  ALLOWED_TRANSITIONS,
  DEFAULT_SEVERITY_CONFIG,
} = require('./damage.constants');

const ISO_CHAR_VALUES = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
  K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
  U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

/**
 * Kiểm tra mã container theo chuẩn ISO 6346 (4 chữ + 6 số + 1 check digit).
 */
function validateIso6346(rawCode) {
  const clean = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{4}\d{7}$/.test(clean)) {
    return { valid: false, code: clean, reason: 'Mã container phải gồm 4 chữ cái và 7 chữ số.' };
  }
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = clean[i];
    const val = ch >= '0' && ch <= '9' ? parseInt(ch, 10) : ISO_CHAR_VALUES[ch];
    if (val === undefined) return { valid: false, code: clean, reason: 'Ký tự không hợp lệ.' };
    sum += val * (1 << i);
  }
  const rem = sum % 11;
  const expected = rem === 10 ? 0 : rem;
  const actual = parseInt(clean[10], 10);
  if (expected !== actual) {
    return {
      valid: false,
      code: clean,
      expectedCheckDigit: expected,
      actualCheckDigit: actual,
      reason: `Check digit ISO 6346 sai (kỳ vọng ${expected}, thực tế ${actual}).`,
    };
  }
  return { valid: true, code: clean, checkDigit: expected };
}

/**
 * Chuẩn hóa cấu hình ngưỡng (hỗ trợ cả camelCase lẫn snake_case từ DB).
 */
function normalizeConfig(raw = {}) {
  const src = raw || {};
  return {
    dentDepthSevereMm: Number(src.dentDepthSevereMm ?? src.dent_depth_severe_mm ?? DEFAULT_SEVERITY_CONFIG.dentDepthSevereMm),
    dentDepthModerateMm: Number(src.dentDepthModerateMm ?? src.dent_depth_moderate_mm ?? DEFAULT_SEVERITY_CONFIG.dentDepthModerateMm),
    moderateAreaRatioSevere: Number(src.moderateAreaRatioSevere ?? src.moderate_area_ratio_severe ?? DEFAULT_SEVERITY_CONFIG.moderateAreaRatioSevere),
    moderateCountSevere: Number(src.moderateCountSevere ?? src.moderate_count_severe ?? DEFAULT_SEVERITY_CONFIG.moderateCountSevere),
    confidenceAuto: Number(src.confidenceAuto ?? src.confidence_auto ?? DEFAULT_SEVERITY_CONFIG.confidenceAuto),
    confidenceReview: Number(src.confidenceReview ?? src.confidence_review ?? DEFAULT_SEVERITY_CONFIG.confidenceReview),
    maxRescanAttempts: Number(src.maxRescanAttempts ?? src.max_rescan_attempts ?? DEFAULT_SEVERITY_CONFIG.maxRescanAttempts),
    preExistingIouThreshold: Number(src.preExistingIouThreshold ?? src.pre_existing_iou_threshold ?? DEFAULT_SEVERITY_CONFIG.preExistingIouThreshold),
    slaVerifyMinutes: Number(src.slaVerifyMinutes ?? src.sla_verify_minutes ?? DEFAULT_SEVERITY_CONFIG.slaVerifyMinutes),
    slaLineMinutes: Number(src.slaLineMinutes ?? src.sla_line_minutes ?? DEFAULT_SEVERITY_CONFIG.slaLineMinutes),
  };
}

/**
 * Chấm mức độ cơ bản (1, 2, hoặc 3) cho một vết hư hỏng đơn lẻ theo 6 quy tắc chuẩn.
 */
function evaluateSingleFinding(finding, cfg) {
  const type = String(finding.damageType || finding.damage_type || '').toUpperCase();
  const component = String(finding.component || 'OTHER').toUpperCase();
  const depthMm = finding.estimatedDepthMm ?? finding.estimated_depth_mm ?? null;
  const sizeMm = finding.estimatedSizeMm ?? finding.estimated_size_mm ?? null;
  const areaRatio = Number(finding.areaRatio ?? finding.area_ratio ?? 0);
  const intrudesInterior = Boolean(finding.intrudesInterior || finding.intrudes_interior);

  const reasons = [];

  // Quy tắc 1: Có vết HOLE hoặc CUT_TEAR xuyên vỏ ở bất kỳ mặt nào -> Mức 3
  if (type === 'HOLE' || type === 'CUT_TEAR') {
    reasons.push(`RULE_1_HOLE_OR_CUT_TEAR:${type}`);
    return { severity: SEVERITY_LEVELS.SEVERE, reasons };
  }

  // Quy tắc 2: BROKEN, CRACK hoặc BENT trên bộ phận kết cấu chịu lực -> Mức 3
  if (STRUCTURAL_COMPONENTS.has(component) && ['BROKEN', 'CRACK', 'BENT'].includes(type)) {
    reasons.push(`RULE_2_STRUCTURAL_DAMAGE:${component}:${type}`);
    return { severity: SEVERITY_LEVELS.SEVERE, reasons };
  }

  // Quy tắc 3: DENT/BENT sâu hơn ngưỡng dentDepthSevereMm (mặc định 50mm) hoặc lấn vào lòng container -> Mức 3
  if (['DENT', 'BENT'].includes(type)) {
    if ((depthMm !== null && Number(depthMm) > cfg.dentDepthSevereMm) || intrudesInterior) {
      reasons.push(`RULE_3_DEEP_DENT_OR_BENT:${depthMm ?? 'INTERIOR'}mm>${cfg.dentDepthSevereMm}mm`);
      return { severity: SEVERITY_LEVELS.SEVERE, reasons };
    }
  }

  // Quy tắc 4: DOOR_LOCK_DAMAGE hoặc DOOR_LOCKING_BAR bị gãy/mất -> Mức 3
  if (
    type === 'DOOR_LOCK_DAMAGE' ||
    (component === 'DOOR_LOCKING_BAR' && ['BROKEN', 'MISSING_PART', 'BENT'].includes(type))
  ) {
    reasons.push(`RULE_4_DOOR_LOCK_DAMAGE:${component}:${type}`);
    return { severity: SEVERITY_LEVELS.SEVERE, reasons };
  }

  // Quy tắc 6: CSC_PLATE bị mất hoặc không đọc được -> Mức 3
  if (component === 'CSC_PLATE' && ['MISSING_PART', 'BROKEN', 'CORROSION', 'CRACK'].includes(type)) {
    reasons.push(`RULE_6_CSC_PLATE_INVALID:${type}`);
    return { severity: SEVERITY_LEVELS.SEVERE, reasons };
  }

  // Mức 2 (MODERATE): móp/cong từ ngưỡng trung bình (mặc định >= 20mm), nứt/gãy phụ kiện không chịu lực,
  // rỉ sét diện rộng (>= 10% mặt), mất bộ phận phụ, hoặc gioăng cửa hỏng
  if (['DENT', 'BENT'].includes(type)) {
    if (depthMm !== null && Number(depthMm) >= cfg.dentDepthModerateMm) {
      return { severity: SEVERITY_LEVELS.MODERATE, reasons: [] };
    }
    if (sizeMm !== null && Number(sizeMm) >= 150) {
      return { severity: SEVERITY_LEVELS.MODERATE, reasons: [] };
    }
    return { severity: SEVERITY_LEVELS.MINOR, reasons: [] };
  }

  if (['BROKEN', 'CRACK', 'MISSING_PART'].includes(type)) {
    return { severity: SEVERITY_LEVELS.MODERATE, reasons: [] };
  }

  if (type === 'CORROSION') {
    return {
      severity: areaRatio >= 0.10 ? SEVERITY_LEVELS.MODERATE : SEVERITY_LEVELS.MINOR,
      reasons: [],
    };
  }

  // OLD_DG_LABEL hoặc vết nhẹ khác -> Mức 1 (trừ khi caller truyền severity tường minh cho vết MANUAL)
  if (finding.source === 'MANUAL' && Number.isInteger(finding.severity) && finding.severity >= 0 && finding.severity <= 3) {
    return { severity: finding.severity, reasons: finding.severity === 3 ? ['MANUAL_SEVERE'] : [] };
  }

  return { severity: SEVERITY_LEVELS.MINOR, reasons: [] };
}

/**
 * Hàm thuần chính theo mục 3.7:
 * evaluateSeverity(findings, config) -> { level, isSuspected, triggeredRules[], evaluatedFindings[] }
 */
function evaluateSeverity(findings = [], rawConfig = {}) {
  const cfg = normalizeConfig(rawConfig);
  const list = Array.isArray(findings) ? findings : [];

  if (list.length === 0) {
    return {
      level: SEVERITY_LEVELS.NONE,
      isSuspected: false,
      triggeredRules: [],
      evaluatedFindings: [],
      ignoredCount: 0,
    };
  }

  const triggeredRules = new Set();
  const evaluatedFindings = [];
  let maxConfirmedLevel = SEVERITY_LEVELS.NONE;
  let maxOverallLevel = SEVERITY_LEVELS.NONE;
  let anySuspectedCausesSevere = false;
  let anySuspected = false;
  let ignoredCount = 0;

  // Gom nhóm các vết mức 2 theo mặt (areaRatio) và theo bộ phận (count) cho Quy tắc 5
  const moderateAreaByFace = new Map();
  const moderateCountByComponent = new Map();
  const moderateSuspectedByFace = new Map();
  const moderateSuspectedByComponent = new Map();

  for (const raw of list) {
    const isManual = String(raw.source || 'AI').toUpperCase() === 'MANUAL';
    const conf = isManual ? 1.0 : Number(raw.confidence ?? 1.0);
    const { severity, reasons } = evaluateSingleFinding(raw, cfg);

    // Điểm tin cậy < confidenceReview -> bỏ qua khi tính mức độ nhưng VẪN LƯU
    if (!isManual && conf < cfg.confidenceReview) {
      ignoredCount += 1;
      evaluatedFindings.push({
        ...raw,
        confidence: conf,
        severity,
        isSuspected: false,
        isIgnoredLowConf: true,
      });
      continue;
    }

    const isSuspected = !isManual && conf >= cfg.confidenceReview && conf < cfg.confidenceAuto;
    if (isSuspected) anySuspected = true;

    reasons.forEach((r) => triggeredRules.add(r));

    if (severity > maxOverallLevel) maxOverallLevel = severity;
    if (!isSuspected && severity > maxConfirmedLevel) maxConfirmedLevel = severity;
    if (isSuspected && severity === SEVERITY_LEVELS.SEVERE) {
      anySuspectedCausesSevere = true;
    }

    // Thống kê vết mức 2 cho Quy tắc 5 (tổng diện tích trên 1 mặt > 30% hoặc >= 3 vết trên cùng bộ phận)
    if (severity === SEVERITY_LEVELS.MODERATE) {
      const face = String(raw.face || 'LEFT').toUpperCase();
      const comp = String(raw.component || 'OTHER').toUpperCase();
      const area = Number(raw.areaRatio ?? raw.area_ratio ?? 0);

      moderateAreaByFace.set(face, (moderateAreaByFace.get(face) || 0) + area);
      moderateCountByComponent.set(comp, (moderateCountByComponent.get(comp) || 0) + 1);
      if (isSuspected) {
        moderateSuspectedByFace.set(face, true);
        moderateSuspectedByComponent.set(comp, true);
      }
    }

    evaluatedFindings.push({
      ...raw,
      confidence: conf,
      severity,
      isSuspected,
      isIgnoredLowConf: false,
    });
  }

  // Quy tắc 5a: Tổng diện tích vết mức 2 trên 1 mặt > moderateAreaRatioSevere (30%) -> Mức 3
  for (const [face, totalArea] of moderateAreaByFace.entries()) {
    if (totalArea > cfg.moderateAreaRatioSevere) {
      triggeredRules.add(
        `RULE_5A_MODERATE_AREA_OVER_LIMIT:${face}:${Math.round(totalArea * 100)}%>${Math.round(cfg.moderateAreaRatioSevere * 100)}%`
      );
      maxOverallLevel = SEVERITY_LEVELS.SEVERE;
      if (moderateSuspectedByFace.get(face)) anySuspectedCausesSevere = true;
      else maxConfirmedLevel = SEVERITY_LEVELS.SEVERE;
    }
  }

  // Quy tắc 5b: >= moderateCountSevere (3) vết mức 2 trên cùng 1 bộ phận -> Mức 3
  for (const [comp, count] of moderateCountByComponent.entries()) {
    if (count >= cfg.moderateCountSevere) {
      triggeredRules.add(`RULE_5B_MODERATE_COUNT_OVER_LIMIT:${comp}:${count}>=${cfg.moderateCountSevere}`);
      maxOverallLevel = SEVERITY_LEVELS.SEVERE;
      if (moderateSuspectedByComponent.get(comp)) anySuspectedCausesSevere = true;
      else maxConfirmedLevel = SEVERITY_LEVELS.SEVERE;
    }
  }

  const finalSuspected =
    maxOverallLevel === SEVERITY_LEVELS.SEVERE
      ? maxConfirmedLevel < SEVERITY_LEVELS.SEVERE && anySuspectedCausesSevere
      : anySuspected && maxConfirmedLevel < maxOverallLevel;

  return {
    level: maxOverallLevel,
    isSuspected: finalSuspected,
    triggeredRules: [...triggeredRules],
    evaluatedFindings,
    ignoredCount,
  };
}

/**
 * Kiểm tra chuyển trạng thái hợp lệ theo máy trạng thái DamageReport (mục 5).
 * Không hợp lệ -> throw Error với statusCode = 409.
 */
function assertValidTransition(fromStatus, toStatus, { previousStatus = null } = {}) {
  const from = String(fromStatus || '').toUpperCase();
  const to = String(toStatus || '').toUpperCase();

  if (from === 'DISPUTED' && previousStatus && to === String(previousStatus).toUpperCase()) {
    return true;
  }

  const allowed = ALLOWED_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    const err = new Error(`Không thể chuyển trạng thái phiếu hư hỏng từ ${from} sang ${to}.`);
    err.statusCode = 409;
    throw err;
  }
  return true;
}

/**
 * Tính IoU giữa 2 bounding box { x, y, w, h } (hoặc { x1, y1, x2, y2 }).
 */
function computeBboxIoU(a, b) {
  if (!a || !b) return 0;
  const toXyxy = (box) => {
    if (box.x1 !== undefined && box.x2 !== undefined) {
      return [Number(box.x1), Number(box.y1), Number(box.x2), Number(box.y2)];
    }
    const x = Number(box.x || 0);
    const y = Number(box.y || 0);
    const w = Number(box.w || 0);
    const h = Number(box.h || 0);
    return [x, y, x + w, y + h];
  };

  const [ax1, ay1, ax2, ay2] = toXyxy(a);
  const [bx1, by1, bx2, by2] = toXyxy(b);
  const ix1 = Math.max(ax1, bx1);
  const iy1 = Math.max(ay1, by1);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const interW = Math.max(0, ix2 - ix1);
  const interH = Math.max(0, iy2 - iy1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const areaA = Math.max(0, ax2 - ax1) * Math.max(0, ay2 - ay1);
  const areaB = Math.max(0, bx2 - bx1) * Math.max(0, by2 - by1);
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

/**
 * Đánh dấu isPreExisting = true cho vết trùng mặt + bộ phận + loại + IoU >= threshold so với lần quét trước.
 */
function markPreExistingFindings(newFindings = [], previousFindings = [], iouThreshold = 0.5) {
  const prevList = Array.isArray(previousFindings) ? previousFindings : [];
  return (Array.isArray(newFindings) ? newFindings : []).map((f) => {
    const matched = prevList.some((p) => {
      const sameFace = String(p.face || '').toUpperCase() === String(f.face || '').toUpperCase();
      const sameComp = String(p.component || '').toUpperCase() === String(f.component || '').toUpperCase();
      const sameType = String(p.damageType || p.damage_type || '').toUpperCase() === String(f.damageType || f.damage_type || '').toUpperCase();
      if (!sameFace || !sameComp || !sameType) return false;
      return computeBboxIoU(f.bbox, p.bbox) >= iouThreshold;
    });
    return { ...f, isPreExisting: matched };
  });
}

module.exports = {
  validateIso6346,
  normalizeConfig,
  evaluateSingleFinding,
  evaluateSeverity,
  assertValidTransition,
  computeBboxIoU,
  markPreExistingFindings,
};
