'use strict';

const { nodeEnv } = require('../config/env');

/**
 * Global error handler middleware.
 * Phải được đăng ký CUỐI CÙNG sau tất cả routes.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Log lỗi đầy đủ
  console.error('[ErrorHandler]', err.stack || err);

  // Sequelize validation errors
  if (err.name === 'SequelizeValidationError' || err.name === 'SequelizeUniqueConstraintError') {
    const messages = err.errors.map((e) => e.message);
    return res.status(422).json({
      success: false,
      message: 'Dữ liệu không hợp lệ.',
      errors: messages,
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

module.exports = { errorHandler };
