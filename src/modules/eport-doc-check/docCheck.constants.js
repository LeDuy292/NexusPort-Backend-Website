'use strict';

/**
 * Hằng số nghiệp vụ AI Kiểm tra Chứng từ ePort — NexusPort
 * Phạm vi: CHỈ chiều Nhập (PICKUP_IMPORT_FULL) và chiều Xuất (DROPOFF_EXPORT_FULL).
 * Không áp dụng cho container rỗng.
 */

const ServiceType = Object.freeze({
  PICKUP_IMPORT_FULL: 'PICKUP_IMPORT_FULL',
  DROPOFF_EXPORT_FULL: 'DROPOFF_EXPORT_FULL',
});

const DocumentType = Object.freeze({
  E_DO: 'E_DO',
  CUSTOMS_CLEARANCE: 'CUSTOMS_CLEARANCE',
  AUTHORIZATION_LETTER: 'AUTHORIZATION_LETTER',
  BOOKING: 'BOOKING',
  VGM: 'VGM',
  DG_DECLARATION: 'DG_DECLARATION',
  OTHER: 'OTHER',
});

const DocErrorLevel = Object.freeze({
  NONE: 'NONE',
  A_TECHNICAL: 'A_TECHNICAL',
  B_MINOR: 'B_MINOR',
  C_INVALID: 'C_INVALID',
  D_SUSPECTED_FRAUD: 'D_SUSPECTED_FRAUD',
});

const LEVEL_RANK = Object.freeze({
  NONE: 0,
  A_TECHNICAL: 1,
  B_MINOR: 2,
  C_INVALID: 3,
  D_SUSPECTED_FRAUD: 4,
});

const OrderDocStatus = Object.freeze({
  DRAFT: 'DRAFT',
  DOC_CHECKING: 'DOC_CHECKING',
  DOC_VALID: 'DOC_VALID',
  DOC_INVALID: 'DOC_INVALID',
  PENDING_REVIEW: 'PENDING_REVIEW',
  REJECTED_FRAUD: 'REJECTED_FRAUD',
  EXPIRED: 'EXPIRED',
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
});

const ReviewDecision = Object.freeze({
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  FRAUD_CONFIRMED: 'FRAUD_CONFIRMED',
  FRAUD_CLEARED: 'FRAUD_CLEARED',
});

// Bảng chuyển trạng thái tường minh — chuyển trái phép sẽ trả HTTP 409
const ALLOWED_DOC_TRANSITIONS = Object.freeze({
  [OrderDocStatus.DRAFT]: [OrderDocStatus.DOC_CHECKING],
  [OrderDocStatus.DOC_CHECKING]: [
    OrderDocStatus.DRAFT, // chỉ có lỗi kỹ thuật mức A → yêu cầu tải lại
    OrderDocStatus.DOC_VALID,
    OrderDocStatus.DOC_INVALID,
    OrderDocStatus.PENDING_REVIEW,
  ],
  [OrderDocStatus.DOC_INVALID]: [
    OrderDocStatus.DOC_CHECKING, // khách tải lại file hoặc dữ liệu gốc thay đổi
    OrderDocStatus.EXPIRED, // quá 48h không khắc phục
  ],
  [OrderDocStatus.PENDING_REVIEW]: [
    OrderDocStatus.DOC_VALID, // nhân viên duyệt hoặc gỡ nghi ngờ
    OrderDocStatus.DOC_INVALID, // nhân viên từ chối kèm lý do
    OrderDocStatus.REJECTED_FRAUD, // nhân viên cấp cao xác nhận giả mạo
    OrderDocStatus.DOC_CHECKING, // khách tải file mới trong khi chờ duyệt
  ],
  [OrderDocStatus.DOC_VALID]: [
    OrderDocStatus.AWAITING_PAYMENT,
    OrderDocStatus.DOC_INVALID, // chứng từ bị hủy/hết hạn trước ngày thực hiện
    OrderDocStatus.DOC_CHECKING,
  ],
  [OrderDocStatus.AWAITING_PAYMENT]: [
    OrderDocStatus.DOC_INVALID, // chứng từ bị hủy trước khi hoàn tất
  ],
  [OrderDocStatus.REJECTED_FRAUD]: [],
  [OrderDocStatus.EXPIRED]: [],
});

const DEFAULT_DOC_RULE_CONFIG = Object.freeze({
  ocrConfidenceMin: 0.9,
  maxFileSizeMb: 10,
  lookupMaxRetries: 3,
  reviewSlaMinutes: 15,
  fraudSlaMinutes: 10,
  claimTimeoutMinutes: 5,
  invalidExpireHours: 48,
  recheckIntervalMinutes: 15,
  vgmMinKg: 2000,
  vgmMaxKg: 35000,
});

// Các trường quan trọng: nếu confidence < ocrConfidenceMin → chuyển PENDING_REVIEW
const CRITICAL_FIELDS = Object.freeze([
  'doNumber',
  'bookingNo',
  'declarationNo',
  'containerNo',
  'validUntil',
  'cutoffTime',
  'consigneeName',
  'vgmWeightKg',
]);

const DOCUMENT_TYPE_LABELS = Object.freeze({
  E_DO: 'Lệnh giao hàng điện tử (e-D/O)',
  CUSTOMS_CLEARANCE: 'Chứng từ hải quan (Mã vạch)',
  AUTHORIZATION_LETTER: 'Giấy giới thiệu chủ hàng',
  BOOKING: 'Booking xác nhận hạ hàng xuất',
  VGM: 'Phiếu xác nhận khối lượng (VGM)',
  DG_DECLARATION: 'Tờ khai hàng nguy hiểm (DG)',
  OTHER: 'Chứng từ khác',
});

const ALLOWED_MIME_TYPES = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
]);

const DEFAULT_REQUIREMENTS_BY_SERVICE = Object.freeze({
  [ServiceType.PICKUP_IMPORT_FULL]: [
    {
      documentType: DocumentType.E_DO,
      required: true,
      conditionExpr: null,
      requiredFields: ['doNumber', 'shippingLine', 'blNumber', 'containerNo', 'consigneeName', 'validUntil'],
      requiresSignatureOrStamp: false,
      hasQrOrBarcode: true,
    },
    {
      documentType: DocumentType.CUSTOMS_CLEARANCE,
      required: true,
      conditionExpr: null,
      requiredFields: ['declarationNo', 'containerNo', 'clearanceStatus'],
      requiresSignatureOrStamp: false,
      hasQrOrBarcode: true,
    },
    {
      documentType: DocumentType.AUTHORIZATION_LETTER,
      required: false,
      conditionExpr: 'applicantNotConsignee=true',
      requiredFields: ['grantorName', 'granteeName', 'referenceNo', 'issueDate'],
      requiresSignatureOrStamp: true,
      hasQrOrBarcode: false,
    },
  ],
  [ServiceType.DROPOFF_EXPORT_FULL]: [
    {
      documentType: DocumentType.BOOKING,
      required: true,
      conditionExpr: null,
      requiredFields: ['bookingNo', 'shippingLine', 'vesselVoyage', 'portOfDischarge', 'cutoffTime'],
      requiresSignatureOrStamp: false,
      hasQrOrBarcode: true,
    },
    {
      documentType: DocumentType.CUSTOMS_CLEARANCE,
      required: true,
      conditionExpr: null,
      requiredFields: ['declarationNo', 'containerNo', 'clearanceStatus'],
      requiresSignatureOrStamp: false,
      hasQrOrBarcode: true,
    },
    {
      documentType: DocumentType.VGM,
      required: true,
      conditionExpr: null,
      requiredFields: ['containerNo', 'vgmWeightKg', 'declarantName', 'weighingMethod', 'declarationDate'],
      requiresSignatureOrStamp: true,
      hasQrOrBarcode: false,
    },
    {
      documentType: DocumentType.DG_DECLARATION,
      required: false,
      conditionExpr: 'isDangerousGoods=true',
      requiredFields: ['containerNo', 'unNumber', 'dgClass', 'declarantName'],
      requiresSignatureOrStamp: true,
      hasQrOrBarcode: false,
    },
  ],
});

module.exports = {
  ServiceType,
  DocumentType,
  DocErrorLevel,
  LEVEL_RANK,
  OrderDocStatus,
  ReviewDecision,
  ALLOWED_DOC_TRANSITIONS,
  DEFAULT_DOC_RULE_CONFIG,
  CRITICAL_FIELDS,
  DOCUMENT_TYPE_LABELS,
  ALLOWED_MIME_TYPES,
  DEFAULT_REQUIREMENTS_BY_SERVICE,
};
