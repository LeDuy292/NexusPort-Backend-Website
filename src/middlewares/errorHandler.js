'use strict';

const { nodeEnv } = require('../config/env');

const FIELD_LABELS_VI = Object.freeze({
  code: 'mã số',
  shipping_line_code: 'mã hãng tàu',
  carrier_code: 'mã đơn vị vận tải',
  company_code: 'mã doanh nghiệp',
  tax_code: 'mã số thuế',
  business_license: 'số giấy phép kinh doanh',
  gate_code: 'mã cổng',
  lane_code: 'mã làn',
  equipment_code: 'mã thiết bị',
  service_code: 'mã dịch vụ',
  tariff_code: 'mã biểu cước',
  booking_code: 'mã booking',
  vessel_code: 'mã tàu',
  voyage_code: 'mã chuyến tàu',
  voyage_number: 'số chuyến tàu',
  imo_number: 'số IMO tàu',
  block_code: 'mã block bãi',
  slot_code: 'mã vị trí bãi',
  plug_code: 'mã ổ cắm container lạnh',
  container_no: 'số container',
  container_number: 'số container',
  plate_number: 'biển số xe',
  vehicle_plate: 'biển số xe',
  license_plate: 'biển số xe',
  trailer_number: 'số rơ-moóc',
  rfid_tag: 'mã thẻ RFID',
  username: 'tên đăng nhập',
  email: 'email',
  phone: 'số điện thoại',
  phone_number: 'số điện thoại',
  license_number: 'số giấy phép lái xe',
  driver_license: 'số giấy phép lái xe',
  id_card: 'số CCCD/CMND',
  citizen_id: 'số CCCD/CMND',
  bl_number: 'số vận đơn (B/L)',
  bill_of_lading: 'số vận đơn (B/L)',
  edo_code: 'mã lệnh e-DO',
  do_number: 'số lệnh giao hàng (D/O)',
  manifest_number: 'số manifest',
  declaration_number: 'số tờ khai',
  seal_number: 'số seal',
  eir_number: 'số phiếu e-EIR',
  order_code: 'mã đơn hàng',
  invoice_number: 'số hóa đơn',
  visit_reference: 'mã lượt bãi',
  pickup_code: 'mã lấy hàng',
  name: 'tên',
});

function getFieldLabel(rawField) {
  if (!rawField) return null;
  const normalized = String(rawField)
    .trim()
    .replace(/["`]/g, '')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase();
  if (FIELD_LABELS_VI[normalized]) return FIELD_LABELS_VI[normalized];
  if (normalized.endsWith('_code') || normalized === 'code') return 'mã số';
  if (normalized.endsWith('_number') || normalized.endsWith('_no')) return 'mã số';
  return normalized;
}

function parsePgUniqueDetail(detail, constraint) {
  const detailStr = String(detail || '');
  // Standard Postgres format: Key (col1, col2)=(val1, val2) already exists.
  const match = detailStr.match(/Key \(([^)]+)\)=\(([^)]+)\)/i);
  if (match) {
    const rawCols = match[1].split(',').map((c) => c.trim()).filter(Boolean);
    const rawVals = match[2].split(',').map((v) => v.trim()).filter(Boolean);
    const labels = rawCols.map(getFieldLabel).filter(Boolean);
    const labelText = labels.length ? labels.join(' / ') : 'mã số';
    const valueText = rawVals.length ? ` "${rawVals.join(' - ')}"` : '';
    return `Lỗi trùng ${labelText}${valueText}: dữ liệu này đã tồn tại trong hệ thống.`;
  }

  const constraintStr = String(constraint || '').toLowerCase();
  for (const [key, label] of Object.entries(FIELD_LABELS_VI)) {
    if (constraintStr.includes(key)) {
      return `Lỗi trùng ${label}: dữ liệu này đã tồn tại trong hệ thống.`;
    }
  }
  return 'Lỗi trùng mã số hoặc dữ liệu duy nhất đã tồn tại trong hệ thống.';
}

function translatePgError(err) {
  const pg = err?.original || err?.parent || err;
  const sqlState = pg?.code;
  if (!sqlState || typeof sqlState !== 'string') return null;

  switch (sqlState) {
    case '23505':
      return {
        statusCode: 409,
        code: 'DUPLICATE_ENTRY',
        message: parsePgUniqueDetail(pg.detail, pg.constraint),
      };
    case '23503': {
      const detail = String(pg.detail || '');
      if (/still referenced/i.test(detail)) {
        return {
          statusCode: 409,
          code: 'FOREIGN_KEY_IN_USE',
          message: 'Không thể xóa vì dữ liệu này đang được sử dụng bởi bản ghi khác trong hệ thống.',
        };
      }
      return {
        statusCode: 400,
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Dữ liệu liên kết không tồn tại hoặc không hợp lệ. Vui lòng kiểm tra lại.',
      };
    }
    case '23502': {
      const label = getFieldLabel(pg.column);
      return {
        statusCode: 400,
        code: 'MISSING_REQUIRED_FIELD',
        message: label
          ? `Thiếu thông tin bắt buộc (${label}). Vui lòng nhập đầy đủ.`
          : 'Thiếu thông tin bắt buộc. Vui lòng kiểm tra và nhập đầy đủ các trường.',
      };
    }
    case '23514':
      return {
        statusCode: 422,
        code: 'CHECK_VIOLATION',
        message: 'Giá trị nhập vào không thỏa mãn điều kiện nghiệp vụ hợp lệ. Vui lòng kiểm tra lại.',
      };
    case 'P0001':
      return {
        statusCode: 409,
        code: 'BUSINESS_RULE_VIOLATION',
        message: pg.message || err.message || 'Thao tác vi phạm quy tắc nghiệp vụ.',
      };
    case '22P02':
      return {
        statusCode: 400,
        code: 'INVALID_INPUT_FORMAT',
        message: 'Định dạng dữ liệu không hợp lệ (mã định danh, số hoặc ngày giờ). Vui lòng kiểm tra lại.',
      };
    case '22001':
      return {
        statusCode: 400,
        code: 'VALUE_TOO_LONG',
        message: 'Nội dung nhập vào vượt quá độ dài cho phép. Vui lòng rút ngắn lại.',
      };
    case '22003':
      return {
        statusCode: 400,
        code: 'NUMBER_OUT_OF_RANGE',
        message: 'Giá trị số vượt quá giới hạn cho phép.',
      };
    case '40001':
    case '40P01':
      return {
        statusCode: 409,
        code: 'CONCURRENCY_CONFLICT',
        message: 'Dữ liệu đang được cập nhật đồng thời bởi thao tác khác. Vui lòng thử lại.',
      };
    case '53300':
      return {
        statusCode: 503,
        code: 'DB_CONNECTION_LIMIT',
        message: 'Hệ thống dữ liệu đang quá tải tạm thời. Vui lòng thử lại sau ít giây.',
      };
    default:
      return null;
  }
}

/**
 * Global error handler middleware.
 * Phải được đăng ký CUỐI CÙNG sau tất cả routes.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Log lỗi đầy đủ
  console.error('[ErrorHandler]', err.stack || err);

  // Sequelize unique constraint error -> báo rõ trường bị trùng
  if (err.name === 'SequelizeUniqueConstraintError') {
    const pg = err.original || err.parent;
    const firstErr = Array.isArray(err.errors) && err.errors.length ? err.errors[0] : null;
    let message = pg?.detail || pg?.constraint
      ? parsePgUniqueDetail(pg.detail, pg.constraint)
      : null;
    if (!message && firstErr) {
      const label = getFieldLabel(firstErr.path) || 'mã số';
      const val = firstErr.value !== undefined && firstErr.value !== null ? ` "${firstErr.value}"` : '';
      message = `Lỗi trùng ${label}${val}: dữ liệu này đã tồn tại trong hệ thống.`;
    }
    const messages = (err.errors || []).map((e) => e.message);
    return res.status(409).json({
      success: false,
      code: 'DUPLICATE_ENTRY',
      message: message || 'Lỗi trùng mã số hoặc dữ liệu duy nhất đã tồn tại trong hệ thống.',
      errors: messages,
    });
  }

  // Sequelize validation errors
  if (err.name === 'SequelizeValidationError') {
    const messages = (err.errors || []).map((e) => e.message).filter(Boolean);
    return res.status(422).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: messages[0] || 'Dữ liệu không hợp lệ.',
      errors: messages,
    });
  }

  // Sequelize foreign key / raw PostgreSQL errors (23505, 23503, 23502, 23514, P0001, 22P02...)
  const translatedPg = translatePgError(err);
  if (translatedPg) {
    return res.status(translatedPg.statusCode).json({
      success: false,
      code: translatedPg.code,
      message: translatedPg.message,
    });
  }

  // JSON body syntax error
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON',
      message: 'Dữ liệu JSON gửi lên không đúng định dạng.',
    });
  }

  // JWT errors (đã xử lý ở middleware authenticate, nhưng để an toàn)
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Token không hợp lệ hoặc đã hết hạn.',
    });
  }

  // Default: 500 Internal Server Error
  const statusCode = err.statusCode || err.status || 500;
  // Chỉ che nội dung lỗi máy chủ (5xx) khi chạy production. Lỗi nghiệp vụ (4xx, ví dụ 409 chưa đủ điều kiện)
  // do mình chủ động ném ra và cần hiện đúng lý do cho người dùng.
  const exposeMessage = statusCode < 500 || nodeEnv !== 'production';
  const message = exposeMessage
    ? err.message || 'Lỗi không xác định.'
    : 'Lỗi hệ thống nội bộ. Vui lòng thử lại sau.';

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.code && statusCode < 500 ? { code: err.code } : {}),
  });
}

module.exports = { errorHandler, translatePgError, parsePgUniqueDetail };
