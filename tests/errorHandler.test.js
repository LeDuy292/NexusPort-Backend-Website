'use strict';

const { errorHandler, translatePgError } = require('../src/middlewares/errorHandler');

function mockRes() {
  const res = {};
  res.statusCode = null;
  res.body = null;
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

describe('Global errorHandler PostgreSQL & Sequelize error translation', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('23505 raw pg duplicate key with detail returns 409 and specific Vietnamese message', () => {
    const err = {
      code: '23505',
      detail: 'Key (container_no)=(HLXU1234567) already exists.',
      constraint: 'containers_container_no_key',
    };
    const res = mockRes();
    errorHandler(err, {}, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_ENTRY');
    expect(res.body.message).toContain('Lỗi trùng số container');
    expect(res.body.message).toContain('HLXU1234567');
  });

  test('SequelizeUniqueConstraintError returns 409 and specific field label', () => {
    const err = {
      name: 'SequelizeUniqueConstraintError',
      original: {
        code: '23505',
        detail: 'Key (tax_code)=(0101234567) already exists.',
      },
      errors: [{ path: 'tax_code', value: '0101234567', message: 'tax_code must be unique' }],
    };
    const res = mockRes();
    errorHandler(err, {}, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_ENTRY');
    expect(res.body.message).toContain('mã số thuế');
    expect(res.body.message).toContain('0101234567');
  });

  test('23503 foreign key still referenced returns 409 Vietnamese message', () => {
    const result = translatePgError({
      original: { code: '23503', detail: 'Key (id)=(1) is still referenced from table "bookings".' },
    });
    expect(result.statusCode).toBe(409);
    expect(result.message).toContain('đang được sử dụng');
  });

  test('23502 not-null violation returns 400 with missing field name', () => {
    const result = translatePgError({
      code: '23502',
      column: 'booking_code',
    });
    expect(result.statusCode).toBe(400);
    expect(result.message).toContain('mã booking');
  });

  test('P0001 trigger exception exposes Vietnamese business rule message as 409', () => {
    const err = {
      original: {
        code: 'P0001',
        message: 'Không thể sửa container của booking đã thực hiện',
      },
    };
    const res = mockRes();
    errorHandler(err, {}, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('BUSINESS_RULE_VIOLATION');
    expect(res.body.message).toBe('Không thể sửa container của booking đã thực hiện');
  });

  test('22P02 invalid syntax returns 400 clear message', () => {
    const result = translatePgError({ code: '22P02' });
    expect(result.statusCode).toBe(400);
    expect(result.code).toBe('INVALID_INPUT_FORMAT');
  });
});
