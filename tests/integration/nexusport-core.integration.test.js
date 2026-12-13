/**
 * NexusPort — Integration Test Suite (SE_43)
 *
 * Kiểm thử tích hợp thực tế giữa:
 *  - Express HTTP API (supertest)
 *  - JWT Authentication & RBAC Middleware
 *  - PostgreSQL Database (ràng buộc schema, enum, check constraint, transaction)
 *  - Các module nghiệp vụ: Auth, Admin Billing, Booking Dispatch, ePort Refunds, Mail Queue, Notifications, Yard/Gate
 */
require('dotenv').config();
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { Client } = require('pg');
const app = require('../../src/app');

const JWT_SECRET = process.env.JWT_SECRET || 'NexusPort_Super_Secret_Key_For_Jwt_Authentication_2026!';

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      userId: user.id,
      sub: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      carrier_id: user.carrier_id || null,
      carrierId: user.carrier_id || null,
    },
    JWT_SECRET,
    {
      expiresIn: '1h',
      issuer: process.env.JWT_ISSUER || 'NexusPort',
      audience: process.env.JWT_AUDIENCE || 'NexusPortClients',
    }
  );
}

describe('NexusPort Core Integration Tests', () => {
  let db;
  let adminUser;
  let carrierUser;
  let adminToken;
  let carrierToken;

  beforeAll(async () => {
    db = new Client({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 15000,
    });
    await db.connect();

    const adminRes = await db.query(
      `SELECT u.id, u.username, u.email, u.role, NULL::uuid AS carrier_id
       FROM users u
       WHERE u.is_active = true AND u.role IN ('Administrator', 'Admin')
       LIMIT 1`
    );
    const carrierRes = await db.query(
      `SELECT u.id, u.username, u.email, u.role, cu.carrier_id
       FROM users u
       LEFT JOIN carrier_users cu ON cu.user_id = u.id
       WHERE u.is_active = true
         AND u.role IN ('Transport Company', 'Carrier')
         AND u.email_verified_at IS NOT NULL
       ORDER BY (u.username = 'carrier01') DESC
       LIMIT 1`
    );

    adminUser = adminRes.rows[0];
    carrierUser = carrierRes.rows[0];
    expect(adminUser).toBeDefined();
    expect(carrierUser).toBeDefined();

    adminToken = signToken(adminUser);
    carrierToken = signToken(carrierUser);
  }, 30000);

  afterAll(async () => {
    if (db) await db.end();
  });

  // ─── IT-01: Database & Core Schema Integration ───────────────────────────────
  describe('IT-01: PostgreSQL Schema & Core Tables Integration', () => {
    test('IT-01.1: Kết nối PostgreSQL thành công và tồn tại đầy đủ bảng nghiệp vụ cốt lõi', async () => {
      const requiredTables = [
        'users',
        'carriers',
        'bookings',
        'booking_containers',
        'booking_dispatch_state',
        'gate_entry_orders',
        'gate_transactions',
        'yard_tasks',
        'driver_route_progress',
        'eport_service_drafts',
        'eport_service_order_states',
        'eport_service_payments',
        'eport_service_refunds',
        'eport_service_mail_queue',
        'notifications',
      ];
      const res = await db.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
        [requiredTables]
      );
      const found = res.rows.map((r) => r.table_name);
      for (const tbl of requiredTables) {
        expect(found).toContain(tbl);
      }
    });
  });

  // ─── IT-02: Auth & RBAC Integration (Express ↔ JWT ↔ PostgreSQL) ────────────
  describe('IT-02: Authentication & RBAC Integration', () => {
    test('IT-02.1: Truy cập endpoint bảo vệ không có JWT trả về 401 Unauthorized', async () => {
      const res = await request(app).get('/api/admin/billing');
      expect(res.status).toBe(401);
    });

    test('IT-02.2: Role không phải Admin (hoặc token không hợp lệ) gọi API Admin Billing bị chặn (401/403)', async () => {
      const res = await request(app)
        .get('/api/admin/billing')
        .set('Authorization', `Bearer ${carrierToken}`);
      expect([401, 403]).toContain(res.status);
    });

    test('IT-02.3: Role Administrator gọi API Admin Billing thành công (200) và trả về dữ liệu tổng hợp thật từ DB', async () => {
      const res = await request(app)
        .get('/api/admin/billing')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('paymentTotals');
      expect(res.body.data).toHaveProperty('shiftingTotals');
      expect(Array.isArray(res.body.data.payments)).toBe(true);
    });

    test('IT-02.4: API /api/auth/me xác thực JWT và đọc đúng thông tin user từ PostgreSQL', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      const payload = res.body.data?.user || res.body.user || res.body.data || res.body;
      expect(payload.id || payload.userId).toBe(adminUser.id);
    });
  });

  // ─── IT-03: Booking Dispatch Integration (Express ↔ PostgreSQL) ─────────────
  describe('IT-03: Booking Dispatch Board Integration', () => {
    test('IT-03.1: Admin lấy dữ liệu tổng quan vận hành (/api/admin/overview) thành công từ PostgreSQL', async () => {
      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });
  });

  // ─── IT-04: ePort Refunds, Mail Queue & Notifications DB Integration ────────
  describe('IT-04: ePort Refunds, Mail Queue & Notifications Transactional Integrity', () => {
    test('IT-04.1: Bảng eport_service_refunds chặn trạng thái không hợp lệ (CHECK constraint 23514)', async () => {
      await db.query('BEGIN');
      try {
        const draftRes = await db.query(`SELECT id, carrier_id FROM eport_service_drafts LIMIT 1`);
        expect(draftRes.rows.length).toBeGreaterThan(0);
        const { id: draftId, carrier_id: carrierId } = draftRes.rows[0];

        await expect(
          db.query(
            `INSERT INTO eport_service_refunds(id, draft_id, carrier_id, amount, status, reason, requested_by)
             VALUES(gen_random_uuid(), $1, $2, 100000, 'INVALID_STATUS', 'Integration test', $3)`,
            [draftId, carrierId, carrierUser.id]
          )
        ).rejects.toMatchObject({ code: '23514' });
      } finally {
        await db.query('ROLLBACK');
      }
    });

    test('IT-04.2: Bảng eport_service_refunds chặn số tiền hoàn <= 0 (CHECK constraint 23514)', async () => {
      await db.query('BEGIN');
      try {
        const draftRes = await db.query(`SELECT id, carrier_id FROM eport_service_drafts LIMIT 1`);
        const { id: draftId, carrier_id: carrierId } = draftRes.rows[0];

        await expect(
          db.query(
            `INSERT INTO eport_service_refunds(id, draft_id, carrier_id, amount, status, reason, requested_by)
             VALUES(gen_random_uuid(), $1, $2, 0, 'CANCEL_REQUESTED', 'Integration test', $3)`,
            [draftId, carrierId, carrierUser.id]
          )
        ).rejects.toMatchObject({ code: '23514' });
      } finally {
        await db.query('ROLLBACK');
      }
    });

    test('IT-04.3: Bảng eport_service_mail_queue hỗ trợ đúng 4 loại email (PAYMENT_NOTICE, PAYMENT_RECEIPT, REFUND_BANK_REQ, REFUND_RECEIPT)', async () => {
      const res = await db.query(
        `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'eport_service_mail_queue'::regclass AND conname = 'eport_service_mail_queue_kind_check'`
      );
      expect(res.rows.length).toBe(1);
      const def = res.rows[0].def;
      expect(def).toContain('PAYMENT_NOTICE');
      expect(def).toContain('PAYMENT_RECEIPT');
      expect(def).toContain('REFUND_BANK_REQ');
      expect(def).toContain('REFUND_RECEIPT');
    });

    test('IT-04.4: Ghi & đọc thông báo in-app (notifications channel=app) trong transaction rollback sạch', async () => {
      await db.query('BEGIN');
      try {
        const ins = await db.query(
          `INSERT INTO notifications(id, receiver_user_id, receiver_carrier_id, channel, title, message, is_read, created_at)
           VALUES(gen_random_uuid(), $1, $2, 'app', 'IT Test Notification', 'Kiểm thử tích hợp thông báo chuông', false, now())
           RETURNING id, channel, is_read, title`,
          [carrierUser.id, carrierUser.carrier_id]
        );
        expect(ins.rows[0].channel).toBe('app');
        expect(ins.rows[0].is_read).toBe(false);
        expect(ins.rows[0].title).toBe('IT Test Notification');
      } finally {
        await db.query('ROLLBACK');
      }
    });
  });

  // ─── IT-05: Gate ↔ Yard ↔ Driver Journey Cross-Table Integration ────────────
  describe('IT-05: Gate ↔ Yard ↔ Driver Journey Cross-Table Integration', () => {
    test('IT-05.1: Truy vấn liên kết bookings ↔ gate_transactions ↔ driver_route_progress hoạt động đồng bộ', async () => {
      const res = await db.query(`
        SELECT b.booking_code, b.status::text AS booking_status,
               gt.gate_type::text AS gate_type, gt.status::text AS gate_status,
               pr.arrived_at, pr.destination_key
        FROM bookings b
        JOIN gate_transactions gt ON gt.booking_id = b.id
        LEFT JOIN driver_route_progress pr ON pr.gate_transaction_id = gt.id
        ORDER BY gt.checked_at DESC
        LIMIT 5
      `);
      expect(Array.isArray(res.rows)).toBe(true);
      expect(res.rows.length).toBeGreaterThan(0);
      expect(res.rows[0]).toHaveProperty('booking_code');
      expect(res.rows[0]).toHaveProperty('gate_status');
    });
  });

  // ─── IT-06: Health Check Integration ─────────────────────────────────────────
  describe('IT-06: Express Gateway Health Check', () => {
    test('IT-06.1: GET /api/health trả về 200 OK', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
    });
  });
});
