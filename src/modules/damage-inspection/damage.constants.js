'use strict';

/**
 * Các hằng số & enum chuẩn nghiệp vụ AI kiểm tra hư hỏng container tại cổng (NexusPort).
 */

const DAMAGE_TYPES = Object.freeze([
  'HOLE',
  'CUT_TEAR',
  'DENT',
  'BENT',
  'BROKEN',
  'CRACK',
  'CORROSION',
  'MISSING_PART',
  'DOOR_LOCK_DAMAGE',
  'OLD_DG_LABEL',
]);

const CONTAINER_FACES = Object.freeze([
  'LEFT',
  'RIGHT',
  'FRONT',
  'DOOR',
  'ROOF',
  'UNDERSIDE',
]);

const CONTAINER_COMPONENTS = Object.freeze([
  'SIDE_PANEL',
  'FRONT_PANEL',
  'ROOF_PANEL',
  'DOOR_PANEL',
  'CORNER_POST',
  'CORNER_CASTING',
  'TOP_RAIL',
  'BOTTOM_RAIL',
  'CROSS_MEMBER',
  'DOOR_LOCKING_BAR',
  'DOOR_GASKET',
  'CSC_PLATE',
  'OTHER',
]);

// Bộ phận kết cấu chịu lực chính của container (bất kỳ vết BROKEN/CRACK/BENT nặng đều lên mức 3)
const STRUCTURAL_COMPONENTS = Object.freeze(new Set([
  'CORNER_POST',
  'CORNER_CASTING',
  'TOP_RAIL',
  'BOTTOM_RAIL',
  'CROSS_MEMBER',
]));

const SEVERITY_LEVELS = Object.freeze({
  NONE: 0,
  MINOR: 1,
  MODERATE: 2,
  SEVERE: 3,
});

const SEVERITY_LABELS = Object.freeze({
  0: { code: 'NONE', labelVi: 'Đạt chuẩn (Không hư hỏng)', gateAction: 'AUTO_PASS' },
  1: { code: 'MINOR', labelVi: 'Hư hỏng nhẹ (Mức 1)', gateAction: 'PASS_LOG_EIR' },
  2: { code: 'MODERATE', labelVi: 'Hư hỏng trung bình (Mức 2)', gateAction: 'CONDITIONAL_PASS_NOTIFY_LINE' },
  3: { code: 'SEVERE', labelVi: 'Hư hỏng nặng (Mức 3)', gateAction: 'HOLD_FOR_VERIFICATION' },
});

const QUALITY_ISSUES = Object.freeze(['BLUR', 'OCCLUDED', 'LOW_LIGHT', 'MISSING_FACE']);

const DISPOSITION_TYPES = Object.freeze([
  'QUARANTINE',
  'SEND_TO_MR',
  'REJECT',
  'SWAP_CONTAINER',
  'WRITE_OFF',
]);

const DAMAGE_REPORT_STATUSES = Object.freeze([
  'NEW',
  'PENDING_VERIFICATION',
  'CONFIRMED_SEVERE',
  'AWAITING_LINE_DECISION',
  'UNDER_REPAIR',
  'RESOLVED',
  'DOWNGRADED',
  'REJECTED',
  'DISPUTED',
  'CLOSED',
]);

// Bảng chuyển trạng thái tường minh của DamageReport (chuyển ngoài bảng -> HTTP 409)
const ALLOWED_TRANSITIONS = Object.freeze({
  NEW: ['PENDING_VERIFICATION', 'DISPUTED', 'CLOSED'],
  PENDING_VERIFICATION: ['CONFIRMED_SEVERE', 'AWAITING_LINE_DECISION', 'DOWNGRADED', 'DISPUTED'],
  CONFIRMED_SEVERE: ['AWAITING_LINE_DECISION', 'DISPUTED'],
  AWAITING_LINE_DECISION: ['UNDER_REPAIR', 'REJECTED', 'RESOLVED', 'DISPUTED', 'CLOSED'],
  UNDER_REPAIR: ['RESOLVED', 'DISPUTED'],
  RESOLVED: ['CLOSED', 'DISPUTED'],
  DOWNGRADED: ['CLOSED', 'DISPUTED'],
  REJECTED: ['CLOSED', 'DISPUTED'],
  // DISPUTED có thể quay về previous_status (kiểm tra động trong validateStateTransition)
  DISPUTED: ['PENDING_VERIFICATION', 'CONFIRMED_SEVERE', 'AWAITING_LINE_DECISION', 'UNDER_REPAIR', 'RESOLVED', 'DOWNGRADED', 'REJECTED', 'CLOSED'],
  CLOSED: [],
});

const DEFAULT_SEVERITY_CONFIG = Object.freeze({
  dentDepthSevereMm: 50,
  dentDepthModerateMm: 20,
  moderateAreaRatioSevere: 0.30,
  moderateCountSevere: 3,
  confidenceAuto: 0.85,
  confidenceReview: 0.60,
  maxRescanAttempts: 1,
  preExistingIouThreshold: 0.50,
  slaVerifyMinutes: 5,
  slaLineMinutes: 60,
});

// Ánh xạ 5 lớp từ model YOLOv8n nội bộ (container_damage.onnx) sang chuẩn DamageType
const YOLO_CLASS_TO_DOMAIN = Object.freeze({
  'DAMAGE - DEFRAME': { damageType: 'BENT', defaultComponent: 'CORNER_POST', estimatedDepthMm: 60 },
  'DAMAGE - HOLE': { damageType: 'HOLE', defaultComponent: 'SIDE_PANEL', estimatedDepthMm: null },
  'DAMAGE - MAJOR DENT': { damageType: 'DENT', defaultComponent: 'SIDE_PANEL', estimatedDepthMm: 65 },
  'DAMAGE - MINOR DENT': { damageType: 'DENT', defaultComponent: 'SIDE_PANEL', estimatedDepthMm: 25 },
  'DAMAGE - RUST': { damageType: 'CORROSION', defaultComponent: 'SIDE_PANEL', estimatedDepthMm: null },
});

module.exports = {
  DAMAGE_TYPES,
  CONTAINER_FACES,
  CONTAINER_COMPONENTS,
  STRUCTURAL_COMPONENTS,
  SEVERITY_LEVELS,
  SEVERITY_LABELS,
  QUALITY_ISSUES,
  DISPOSITION_TYPES,
  DAMAGE_REPORT_STATUSES,
  ALLOWED_TRANSITIONS,
  DEFAULT_SEVERITY_CONFIG,
  YOLO_CLASS_TO_DOMAIN,
};
