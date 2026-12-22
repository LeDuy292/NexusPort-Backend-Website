'use strict';

require('../src/config/env');
const yardService = require('../src/modules/yard/yard.service');
const { sequelize } = require('../src/config/database');

// Số container hợp lệ theo ISO 6346 (database kiểm tra số kiểm tra cuối)
function iso6346(ownerAndSerial) {
  const letter = {};
  let value = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (value % 11 === 0) value += 1;
    letter[ch] = value;
    value += 1;
  }
  const sum = [...ownerAndSerial].reduce((acc, ch, i) => acc + (letter[ch] ?? Number(ch)) * 2 ** i, 0);
  return `${ownerAndSerial}${(sum % 11) % 10}`;
}

// Container riêng của bộ test, có một lượt lưu bãi đã kết thúc (không phụ thuộc dữ liệu có sẵn)
const TEST_CONTAINER = iso6346(`TSTU${Math.floor(100000 + Math.random() * 900000)}`);
const fixture = {};

beforeAll(async () => {
  const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
  const [type] = await q(`SELECT id FROM container_types ORDER BY code LIMIT 1`);
  const [slot] = await q(`SELECT ys.id FROM yard_slots ys JOIN yard_blocks yb ON yb.id = ys.block_id ORDER BY yb.code, ys.bay, ys.row_no, ys.tier LIMIT 1`);
  const [user] = await q(`SELECT id FROM users WHERE full_name IS NOT NULL ORDER BY created_at LIMIT 1`);
  const [container] = await q(
    `INSERT INTO containers (container_no, container_type_id) VALUES (:no, :type) RETURNING id`,
    { no: TEST_CONTAINER, type: type.id });
  fixture.containerId = container.id;
  const [position] = await q(
    `INSERT INTO container_positions (id, container_id, slot_id, placed_by, placed_at, removed_at, is_current)
     VALUES (gen_random_uuid(), :c, :s, :u, now() - interval '3 days', now() - interval '1 day', false) RETURNING id`,
    { c: container.id, s: slot.id, u: user?.id || null });
  fixture.positionId = position.id;
});

afterAll(async () => {
  if (fixture.positionId) await sequelize.query(`DELETE FROM container_positions WHERE id = :id`, { replacements: { id: fixture.positionId } }).catch(() => {});
  if (fixture.containerId) await sequelize.query(`DELETE FROM containers WHERE id = :id`, { replacements: { id: fixture.containerId } }).catch(() => {});
});

describe('Yard Slot & Container History Feature', () => {
  describe('parseSlotCode', () => {
    it('parses standard dot-separated slot code (e.g. C01.06.01.1)', () => {
      const parsed = yardService.parseSlotCode('C01.06.01.1');
      expect(parsed).toEqual({
        block: 'C01',
        bay: 6,
        row: 1,
        tier: 1,
      });
    });

    it('parses dash-separated slot code with block prefix (e.g. BLOCK A-01-02-3)', () => {
      const parsed = yardService.parseSlotCode('BLOCK A-01-02-3');
      expect(parsed).toEqual({
        block: 'A',
        bay: 1,
        row: 2,
        tier: 3,
      });
    });

    it('returns null for pure container numbers or invalid inputs', () => {
      expect(yardService.parseSlotCode('HLCU7719204')).toBeNull();
      expect(yardService.parseSlotCode('')).toBeNull();
      expect(yardService.parseSlotCode(null)).toBeNull();
    });
  });

  describe('getSlotOccupancyHistory', () => {
    it('finds slot occupancy history by container number (Timeline)', async () => {
      const result = await yardService.getSlotOccupancyHistory({
        containerNo: TEST_CONTAINER,
        order: 'DESC',
      });

      expect(result).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeGreaterThan(0);

      const firstItem = result.items[0];
      expect(firstItem.container.containerNo).toBe(TEST_CONTAINER);
      expect(firstItem.slot).toHaveProperty('slotCode');
      expect(firstItem.slot).toHaveProperty('blockCode');
      expect(firstItem.slot).toHaveProperty('bay');
      expect(firstItem.slot).toHaveProperty('row');
      expect(firstItem.slot).toHaveProperty('tier');
      expect(firstItem).toHaveProperty('placedAt');
      expect(firstItem).toHaveProperty('duration');
      expect(firstItem).toHaveProperty('placedBy');
      expect(firstItem.placedBy).toHaveProperty('fullName');
      expect(firstItem.placedBy).toHaveProperty('role');

      // Verify pagination structure
      expect(result.pagination).toMatchObject({
        page: 1,
        limit: 10,
        hasNext: expect.any(Boolean),
        hasPrev: false,
      });
      expect(result.pagination.totalItems).toBeGreaterThanOrEqual(1);
    });

    it('finds container history by slot code', async () => {
      const result = await yardService.getSlotOccupancyHistory({
        slotCode: 'C01.12.01.1',
      });

      expect(result).toBeDefined();
      expect(Array.isArray(result.items)).toBe(true);
      if (result.items.length > 0) {
        const item = result.items[0];
        expect(item.slot.blockCode).toBe('C01');
        expect(item.slot.bay).toBe(12);
        expect(item.slot.row).toBe(1);
        expect(item.slot.tier).toBe(1);
      }
    });

    it('supports pagination with custom limit and page', async () => {
      const result = await yardService.getSlotOccupancyHistory({
        limit: 2,
        page: 1,
      });

      expect(result.pagination.limit).toBe(2);
      expect(result.pagination.page).toBe(1);
      expect(result.items.length).toBeLessThanOrEqual(2);
    });
  });

  describe('exportSlotOccupancyHistoryCsv', () => {
    it('exports CSV formatted with UTF-8 BOM and required column headers', async () => {
      const csv = await yardService.exportSlotOccupancyHistoryCsv({
        containerNo: TEST_CONTAINER,
      });

      expect(typeof csv).toBe('string');
      // Starts with UTF-8 BOM
      expect(csv.charCodeAt(0)).toBe(0xFEFF);

      // Contains essential headers
      expect(csv).toContain('STT');
      expect(csv).toContain('Mã Lượt Lưu');
      expect(csv).toContain('Số Container');
      expect(csv).toContain('Vị Trí Slot');
      expect(csv).toContain('Thời Gian Vào (Bắt đầu)');
      expect(csv).toContain('Thời Gian Rời (Kết thúc)');
      expect(csv).toContain('Thời Lượng Lưu');
      expect(csv).toContain('Người Thực Hiện (Họ tên)');

      // Contains the container number in the rows
      expect(csv).toContain(TEST_CONTAINER);
    });
  });
});

