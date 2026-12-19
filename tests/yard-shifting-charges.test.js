'use strict';

jest.mock('../src/config/database', () => ({
  sequelize: {
    query: jest.fn(),
  },
}));

const { sequelize } = require('../src/config/database');
const shifting = require('../src/modules/yard/yard-shifting-charges');

describe('Yard Shifting Charges (Đảo container) — Full Edge-Case Test Suite', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.PAYOS_CLIENT_ID;
    delete process.env.PAYOS_API_KEY;
    delete process.env.PAYOS_CHECKSUM_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('1. Biểu phí đảo container (feeFor) & phân loại phí', () => {
    test('Container 20ft (20GP, 20DC, 20RF, 22G1 -> 20ft) áp phí 350.000đ', () => {
      expect(shifting.feeFor('20GP')).toBe(350000);
      expect(shifting.feeFor('20FT')).toBe(350000);
      expect(shifting.feeFor('20RF')).toBe(350000);
    });

    test('Container 40ft/45ft hoặc không rõ loại áp phí 550.000đ', () => {
      expect(shifting.feeFor('40HC')).toBe(550000);
      expect(shifting.feeFor('40RF')).toBe(550000);
      expect(shifting.feeFor('45HC')).toBe(550000);
      expect(shifting.feeFor('')).toBe(550000);
      expect(shifting.feeFor(null)).toBe(550000);
    });

    test('Mã ISO 4 ký tự container 20ft (22G1, 22R1) áp đúng phí 350.000đ (không tính nhầm 40ft)', () => {
      expect(shifting.feeFor('22G1')).toBe(350000);
      expect(shifting.feeFor('22R1')).toBe(350000);
      expect(shifting.feeFor('45G1')).toBe(550000);
      expect(shifting.feeFor('45R1')).toBe(550000);
    });

    test('Phân biệt chính xác phí đảo (shifting) và phí hư hỏng (damage)', () => {
      expect(shifting.isDamageCharge({ source_key: 'TASK:MOV-01', code: 'PD-261219-ABCD' })).toBe(false);
      expect(shifting.isDamageCharge({ source_key: 'PLAN:RST-01', code: 'PD-261219-EFGH' })).toBe(false);
      expect(shifting.isDamageCharge({ source_key: 'DAMAGE:INC-01', code: 'HH-261219-1234' })).toBe(true);
    });
  });

  describe('2. Đồng bộ phí đảo (syncCharges) — Chiều xuất vs Chiều nhập, hủy, tính phí đôi', () => {
    test('Chỉ tính phí đảo cho container thuộc booking chiều XUẤT (dropoff), bỏ qua container không có booking xuất', async () => {
      const inserted = [];
      sequelize.query.mockImplementation(async (sql, opts) => {
        if (sql.includes('CREATE TABLE IF NOT EXISTS yard_shifting_charges')) return [];
        if (sql.includes('FROM yard_tasks')) {
          return [
            { code: 'MOV-EXP-01', no: 'MSCU1111111', fee: 0, type: '20GP', reason: 'Đảo cont xuất' },
            { code: 'MOV-IMP-01', no: 'HLXU2222222', fee: 0, type: '40HC', reason: 'Đảo cont nhập' },
          ];
        }
        if (sql.includes('FROM yard_restack_plans')) return [];
        if (sql.includes("b.booking_type::text = 'dropoff'")) {
          // Chỉ MSCU1111111 có booking dropoff
          return [{ no: 'MSCU1111111', bookingId: 'b-1', bookingCode: 'BK-EXP-01', carrierId: 'c-1' }];
        }
        if (sql.includes('INSERT INTO yard_shifting_charges')) {
          inserted.push(opts.replacements);
          return [{ id: 'ch-1', code: opts.replacements.code, container_no: opts.replacements.no, booking_code: opts.replacements.bcode, amount: opts.replacements.amount, status: 'UNPAID' }];
        }
        if (sql.includes('FROM yard_incident_reports')) return [];
        return [];
      });

      const res = await shifting.syncCharges();
      expect(res.created).toBe(1);
      expect(inserted).toHaveLength(1);
      expect(inserted[0]).toMatchObject({
        src: 'TASK:MOV-EXP-01',
        no: 'MSCU1111111',
        amount: 350000,
      });
    });

    test('Chống tính phí đôi (No Double Billing): SQL yard_tasks phải loại trừ các task thuộc yard_restack_plan_steps và chỉ thu 1 lần theo PLAN', async () => {
      const inserted = [];
      let taskSql = '';
      let planSql = '';
      sequelize.query.mockImplementation(async (sql, opts) => {
        if (sql.includes('CREATE TABLE IF NOT EXISTS yard_shifting_charges')) return [];
        if (sql.includes('FROM yard_tasks')) {
          taskSql = sql;
          // Khi SQL có NOT EXISTS yard_restack_plan_steps thì DB không trả về task của restack plan
          return sql.includes('yard_restack_plan_steps')
            ? []
            : [{ code: 'MOV-20261219-AAAA', no: 'MSCU9999999', fee: 550000, type: '40HC', reason: 'NXP-126 Bước 1' }];
        }
        if (sql.includes('FROM yard_restack_plans')) {
          planSql = sql;
          return [{ code: 'RST-20261219-BBBB', no: 'MSCU9999999', fee: 550000, type: '40HC', moves: 2 }];
        }
        if (sql.includes("b.booking_type::text = 'dropoff'")) {
          return [{ no: 'MSCU9999999', bookingId: 'b-2', bookingCode: 'BK-EXP-02', carrierId: 'c-2' }];
        }
        if (sql.includes('INSERT INTO yard_shifting_charges')) {
          inserted.push(opts.replacements);
          return [{ id: `ch-${inserted.length}`, code: opts.replacements.code, container_no: opts.replacements.no, booking_code: opts.replacements.bcode, amount: opts.replacements.amount, status: 'UNPAID' }];
        }
        if (sql.includes('FROM yard_incident_reports')) return [];
        return [];
      });

      const res = await shifting.syncCharges();
      expect(taskSql).toContain('NOT EXISTS (SELECT 1 FROM yard_restack_plan_steps');
      expect(planSql).toContain('"TotalMoves"');
      expect(res.created).toBe(1);
      expect(inserted.map((x) => x.src)).toEqual(['PLAN:RST-20261219-BBBB']);
    });

    test('Chống chạy đồng thời (re-entrancy guard): gọi syncCharges 2 lần song song thì lần 2 bị skip', async () => {
      let releaseFirst;
      const blocker = new Promise((r) => { releaseFirst = r; });
      sequelize.query.mockImplementation(async (sql) => {
        if (sql.includes('FROM yard_tasks')) {
          await blocker;
          return [];
        }
        return [];
      });

      const p1 = shifting.syncCharges();
      const p2 = shifting.syncCharges();
      expect(await p2).toEqual({ skipped: true });
      releaseFirst();
      expect(await p1).toEqual({ created: 0 });
    });
  });

  describe('3. Kiểm tra khóa xuất cổng (unpaidForContainer)', () => {
    test('Tách bạch số khoản & số tiền giữa phí đảo và phí hư hỏng chưa thanh toán', async () => {
      sequelize.query.mockResolvedValueOnce([
        { code: 'PD-261219-1111', source_key: 'TASK:MOV-1', amount: '550000', reason: 'Đảo cont' },
        { code: 'HH-261219-2222', source_key: 'DAMAGE:INC-1', amount: '1500000', reason: 'Móp vỏ' },
      ]);

      const info = await shifting.unpaidForContainer(' mscu9907072 ');
      expect(info.count).toBe(2);
      expect(info.amount).toBe(2050000);
      expect(info.shiftingCount).toBe(1);
      expect(info.shiftingAmount).toBe(550000);
      expect(info.damageCount).toBe(1);
      expect(info.damageAmount).toBe(1500000);
    });

    test('Trả về 0 an toàn khi DB lỗi tạm thời (không làm sập luồng đọc)', async () => {
      sequelize.query.mockRejectedValueOnce(new Error('DB connection reset'));
      const info = await shifting.unpaidForContainer('MSCU9907072');
      expect(info.count).toBe(0);
      expect(info.amount).toBe(0);
    });
  });

  describe('4. Bảo mật & Quyền thanh toán (createPayment / syncPayment)', () => {
    test('Từ chối mã phí không phải UUID (422)', async () => {
      await expect(
        shifting.createPayment({ id: 'u1', role: 'Administrator' }, 'not-a-uuid'),
      ).rejects.toMatchObject({ statusCode: 422 });
    });

    test('Từ chối khi không tìm thấy khoản phí (404)', async () => {
      sequelize.query.mockResolvedValueOnce([]);
      await expect(
        shifting.createPayment({ id: 'u1', role: 'Administrator' }, '11111111-1111-1111-1111-111111111111'),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test('Chặn Transport Company thanh toán khoản phí của công ty khác (403)', async () => {
      sequelize.query
        .mockResolvedValueOnce([{ id: '11111111-1111-1111-1111-111111111111', carrier_id: 'carrier-A', status: 'UNPAID' }])
        .mockResolvedValueOnce([{ carrier_id: 'carrier-B' }]);

      await expect(
        shifting.createPayment({ id: 'u-other', role: 'Transport Company' }, '11111111-1111-1111-1111-111111111111'),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    test('Chặn tạo link thanh toán lại cho khoản phí ĐÃ thanh toán (409)', async () => {
      sequelize.query.mockResolvedValueOnce([
        { id: '11111111-1111-1111-1111-111111111111', carrier_id: 'carrier-A', status: 'PAID' },
      ]);

      await expect(
        shifting.createPayment({ id: 'u-admin', role: 'Administrator' }, '11111111-1111-1111-1111-111111111111'),
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    test('Báo 503 rõ ràng khi PayOS chưa cấu hình env', async () => {
      sequelize.query.mockResolvedValueOnce([
        { id: '11111111-1111-1111-1111-111111111111', carrier_id: 'carrier-A', status: 'UNPAID' },
      ]);

      await expect(
        shifting.createPayment({ id: 'u-admin', role: 'Administrator' }, '11111111-1111-1111-1111-111111111111'),
      ).rejects.toMatchObject({ statusCode: 503 });
    });
  });
});
