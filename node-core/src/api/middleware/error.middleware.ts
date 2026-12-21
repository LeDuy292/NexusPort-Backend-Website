import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../shared/errors/app-error';
import { sendError } from '../../shared/utils/response';
import { logger } from '../../shared/utils/logger';
import multer from 'multer';

interface PgLikeError extends Error {
  code?: string;
  detail?: string;
  constraint?: string;
  column?: string;
  type?: string;
  original?: PgLikeError;
  parent?: PgLikeError;
}

const FIELD_LABELS_VI: Record<string, string> = {
  code: 'mã số',
  shipping_line_code: 'mã hãng tàu',
  carrier_code: 'mã đơn vị vận tải',
  company_code: 'mã doanh nghiệp',
  tax_code: 'mã số thuế',
  gate_code: 'mã cổng',
  lane_code: 'mã làn',
  equipment_code: 'mã thiết bị',
  service_code: 'mã dịch vụ',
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
  username: 'tên đăng nhập',
  email: 'email',
  phone: 'số điện thoại',
  license_number: 'số giấy phép lái xe',
  bl_number: 'số vận đơn (B/L)',
  edo_code: 'mã lệnh e-DO',
  manifest_number: 'số manifest',
  declaration_number: 'số tờ khai',
  seal_number: 'số seal',
  eir_number: 'số phiếu e-EIR',
  order_code: 'mã đơn hàng',
  invoice_number: 'số hóa đơn',
  visit_reference: 'mã lượt bãi',
  pickup_code: 'mã lấy hàng',
};

function getFieldLabel(raw?: string): string | null {
  if (!raw) return null;
  const norm = raw.trim().replace(/["`]/g, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
  if (FIELD_LABELS_VI[norm]) return FIELD_LABELS_VI[norm];
  if (norm.endsWith('_code') || norm === 'code' || norm.endsWith('_number') || norm.endsWith('_no')) return 'mã số';
  return norm;
}

function parsePgUniqueDetail(detail?: string, constraint?: string): string {
  const match = String(detail || '').match(/Key \(([^)]+)\)=\(([^)]+)\)/i);
  if (match) {
    const labels = match[1].split(',').map((c) => getFieldLabel(c)).filter(Boolean) as string[];
    const vals = match[2].split(',').map((v) => v.trim()).filter(Boolean);
    const labelText = labels.length ? labels.join(' / ') : 'mã số';
    const valueText = vals.length ? ` "${vals.join(' - ')}"` : '';
    return `Lỗi trùng ${labelText}${valueText}: dữ liệu này đã tồn tại trong hệ thống.`;
  }
  const c = String(constraint || '').toLowerCase();
  for (const [k, label] of Object.entries(FIELD_LABELS_VI)) {
    if (c.includes(k)) return `Lỗi trùng ${label}: dữ liệu này đã tồn tại trong hệ thống.`;
  }
  return 'Lỗi trùng mã số hoặc dữ liệu duy nhất đã tồn tại trong hệ thống.';
}

export const errorHandler = (err: PgLikeError, req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.too.large') {
    return sendError(res, 'Dữ liệu yêu cầu quá lớn. Vui lòng giảm số container hoặc độ dài mô tả hàng hóa.', 413, 'PAYLOAD_TOO_LARGE');
  }
  const pg = err.original || err.parent || err;
  if (pg.code === '53300') {
    logger.warn(`Database connection capacity reached for ${req.method} ${req.path}.`);
    res.setHeader('Retry-After', '3');
    return sendError(res, 'Dịch vụ dữ liệu đang bận. Vui lòng thử lại sau ít giây.', 503, 'DB_CONNECTION_LIMIT');
  }
  logger.error(`Error processing ${req.method} ${req.path}:`, err);

  if (err instanceof AppError) {
    const details = 'errors' in err ? err.errors : undefined;
    return sendError(res, err.message, err.statusCode, err.errorCode, details);
  }

  if (err instanceof multer.MulterError) {
    return sendError(res, err.code === 'LIMIT_FILE_SIZE'
      ? 'File Excel không được vượt quá 5 MB.'
      : 'File import không hợp lệ.', 422, 'INVALID_IMPORT_FILE');
  }

  switch (pg.code) {
    case '23505':
      return sendError(res, parsePgUniqueDetail(pg.detail, pg.constraint), 409, 'DUPLICATE_ENTRY');
    case '23503':
      return sendError(
        res,
        /still referenced/i.test(String(pg.detail || ''))
          ? 'Không thể xóa vì dữ liệu này đang được sử dụng bởi bản ghi khác trong hệ thống.'
          : 'Dữ liệu liên kết không tồn tại hoặc không hợp lệ. Vui lòng kiểm tra lại.',
        /still referenced/i.test(String(pg.detail || '')) ? 409 : 400,
        'FOREIGN_KEY_VIOLATION',
      );
    case '23502': {
      const label = getFieldLabel(pg.column);
      return sendError(
        res,
        label
          ? `Thiếu thông tin bắt buộc (${label}). Vui lòng nhập đầy đủ.`
          : 'Thiếu thông tin bắt buộc. Vui lòng kiểm tra và nhập đầy đủ các trường.',
        400,
        'MISSING_REQUIRED_FIELD',
      );
    }
    case '23514':
      return sendError(res, 'Giá trị nhập vào không thỏa mãn điều kiện nghiệp vụ hợp lệ. Vui lòng kiểm tra lại.', 422, 'CHECK_VIOLATION');
    case 'P0001':
      return sendError(res, pg.message || err.message || 'Thao tác vi phạm quy tắc nghiệp vụ.', 409, 'BUSINESS_RULE_VIOLATION');
    case '22P02':
      return sendError(res, 'Định dạng dữ liệu không hợp lệ (mã định danh, số hoặc ngày giờ). Vui lòng kiểm tra lại.', 400, 'INVALID_INPUT_FORMAT');
    case '22001':
      return sendError(res, 'Nội dung nhập vào vượt quá độ dài cho phép. Vui lòng rút ngắn lại.', 400, 'VALUE_TOO_LONG');
    case '22003':
      return sendError(res, 'Giá trị số vượt quá giới hạn cho phép.', 400, 'NUMBER_OUT_OF_RANGE');
    case '40001':
    case '40P01':
      return sendError(res, 'Dữ liệu đang được cập nhật đồng thời bởi thao tác khác. Vui lòng thử lại.', 409, 'CONCURRENCY_CONFLICT');
    default:
      break;
  }

  return sendError(res, 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.', 500, 'INTERNAL_SERVER_ERROR');
};

export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info(`${req.method} ${req.originalUrl} [${res.statusCode}] - ${duration}ms`);
  });
  next();
};

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  // Optional token verification hook
  next();
};
