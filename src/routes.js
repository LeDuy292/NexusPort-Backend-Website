'use strict';

const { Router } = require('express');
const authRoutes = require('./modules/auth/auth.routes');
const protectedRoutes = require('./modules/protected/protected.routes');
const usersRoutes = require('./modules/users/users.routes');
const tripsRoutes = require('./modules/trips/trips.routes');
const yardRoutes = require('./modules/yard/yard.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const dispatcherRoutes = require('./modules/dispatcher/dispatcher.routes');
const gateOverviewRoutes = require('./modules/gate-overview/gateOverview.routes');
const driverBookingRoutes = require('./modules/driver-bookings/driver-bookings.routes');
const dispatchRoutes = require('./modules/booking-dispatch/dispatch.routes');
const gateIotRoutes = require('./modules/gate-iot/gate-iot.routes');
const shippingLineRoutes = require('./modules/shipping-line/shippingLine.routes');
const importDocumentsRoutes = require('./modules/import-documents/importDocuments.routes');
const blImportRoutes = require('./modules/bl-import/blImport.routes');
const cargoNotificationRoutes = require('./modules/cargo-notifications/cargoNotification.routes');
const aiVisionRoutes = require('./modules/ai-vision/aiVision.routes');
const damageInspectionRoutes = require('./modules/damage-inspection/damageInspection.routes');
const eportDocCheckRoutes = require('./modules/eport-doc-check/docCheck.routes');
const { nodeEnv } = require('./config/env');
const { formatYardPosition } = require('./utils/yard-position');

const systemRoutes = Router();
const healthHandler = (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'NexusPort API đang hoạt động.',
    timestamp: new Date().toISOString(),
    environment: nodeEnv,
  });
};
systemRoutes.get('/health', healthHandler);
systemRoutes.get('/api/health', healthHandler);

const { sequelize } = require('./config/database');
const { invalidateLayoutSnapshotCache } = require('./modules/yard/yard-layout');

// Persistent storage for yard reservations across all machines via PostgreSQL
const yardReservationsRoutes = Router();

let yardResTableReady = null;
const ensureYardResTable = () => {
  if (!yardResTableReady) {
    yardResTableReady = sequelize.query(`
      CREATE TABLE IF NOT EXISTS persistent_yard_reservations (
        id TEXT PRIMARY KEY,
        container_no TEXT,
        booking_code TEXT,
        block_code TEXT,
        bay INTEGER,
        row_no INTEGER,
        tier INTEGER,
        size INTEGER,
        status TEXT DEFAULT 'reserved',
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).catch((err) => {
      yardResTableReady = null;
      console.warn('[YardReservations] ensure table warning:', err.message);
    });
  }
  return yardResTableReady;
};

async function upsertYardReservationRow(item) {
  if (!item) return null;
  await ensureYardResTable();
  const lookupNumber = String(item.containerId || item.containerNo || item.booking?.containerId || '').trim().toUpperCase();
  const lookupBooking = String(item.bookingCode || item.booking?.id || '').trim();
  if (lookupNumber && lookupBooking) {
    const [locations] = await sequelize.query('SELECT COALESCE(pickup_location_json(:booking,:number),CASE WHEN :isImport THEN unbooked_import_location(:booking,:number) END) AS location',
      {replacements:{booking:lookupBooking,number:lookupNumber,isImport:item.direction==='IMPORT'||item.booking?.direction==='IMPORT'||/^BK-IMP-/i.test(lookupBooking)}});
    const actual = locations[0]?.location;
    if (actual) item = {...item,...actual};
  }
  const contId = String(item.containerId || item.containerNo || item.booking?.containerId || '').trim().toUpperCase();
  const id = contId || item.posId || `RES-${Date.now()}`;
  const blockCode = String(item.blockCode || item.block || 'A01').trim().toUpperCase();
  const bay = parseInt(item.bay, 10) || 2;
  const rowNo = parseInt(item.row, 10) || 1;
  const tier = parseInt(item.tier, 10) || 1;
  const size = bay % 2 !== 0 ? 20 : (parseInt(item.size, 10) === 20 ? 20 : 40);
  const bookingCode = String(item.bookingCode || item.booking?.id || '').trim();
  const status = String(item.status || 'reserved').trim();
  const coordinate = formatYardPosition(blockCode, bay, rowNo, tier);
  const payload = {
    ...item, containerId: contId || item.containerId, containerNo: contId || item.containerNo,
    blockCode, bay, row: rowNo, tier, size, status, updatedAt: new Date().toISOString(),
    coordinate, slotCode: coordinate, posCode: coordinate, fullLocation: coordinate, slotName: coordinate,
  };

  await sequelize.query(`
    INSERT INTO persistent_yard_reservations (id, container_no, booking_code, block_code, bay, row_no, tier, size, status, data, updated_at)
    VALUES (:id, :contId, :bookingCode, :blockCode, :bay, :rowNo, :tier, :size, :status, :data::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET
      container_no = EXCLUDED.container_no,
      booking_code = EXCLUDED.booking_code,
      block_code = EXCLUDED.block_code,
      bay = EXCLUDED.bay,
      row_no = EXCLUDED.row_no,
      tier = EXCLUDED.tier,
      size = EXCLUDED.size,
      status = EXCLUDED.status,
      data = EXCLUDED.data,
      updated_at = NOW();
  `, {
    replacements: {
      id,
      contId,
      bookingCode,
      blockCode,
      bay,
      rowNo,
      tier,
      size,
      status,
      data: JSON.stringify(payload),
    },
  });
  // Đồng bộ trạng thái sang bảng yard_slots vật lý trên PostgreSQL (nếu slot tồn tại và chưa occupied vật lý)
  try {
    const targetSlotStatus = status === 'in_yard' || status === 'occupied' ? 'occupied' : 'reserved';
    await sequelize.query(`
      UPDATE yard_slots ys
      SET status = :targetSlotStatus
      FROM yard_blocks yb
      WHERE ys.block_id = yb.id
        AND UPPER(yb.code) = :blockCode
        AND ys.bay = :bay
        AND ys.row_no = :rowNo
        AND ys.tier = :tier
        AND ys.status::text != 'occupied';
    `, {
      replacements: { targetSlotStatus, blockCode, bay, rowNo, tier },
    });
  } catch (err) {
    console.warn('[YardReservations] sync yard_slots warning:', err.message);
  }
  return payload;
}

yardReservationsRoutes.get('/', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await ensureYardResTable();
    const [rows] = await sequelize.query(`
      SELECT data, block_code, bay, row_no, tier FROM persistent_yard_reservations ORDER BY updated_at DESC;
    `);
    return res.json(rows.filter(row => row.data).map(row => {
      const coordinate = formatYardPosition(row.block_code, row.bay, row.row_no, row.tier);
      return { ...row.data, coordinate, slotCode: coordinate, posCode: coordinate, fullLocation: coordinate, slotName: coordinate };
    }));
  } catch (err) {
    console.warn('[YardReservations] DB read error:', err.message);
    return res.status(500).json({ success: false, message: 'Không thể đọc vị trí đặt chỗ bãi từ PostgreSQL' });
  }
});

yardReservationsRoutes.post('/', async (req, res) => {
  try {
    const item = req.body;
    if (item) {
      const contId = String(item.containerId || item.containerNo || item.booking?.containerId || '').trim().toUpperCase();
      // Quy tắc phân khu: cont lạnh chỉ vào khu lạnh, cont thường không vào khu lạnh
      try {
        await require('./modules/yard/slot-zone-rules').assertZoneAllowed({
          containerNo: contId,
          blockCode: item.blockCode || item.block,
          typeHint: item.containerType || item.booking?.containerType,
        });
      } catch (err) {
        if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
        throw err;
      }
    }
    const saved = await upsertYardReservationRow(item);
    invalidateLayoutSnapshotCache();
    return res.status(201).json(saved || item);
  } catch (err) {
    console.warn('[YardReservations] DB write error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

yardReservationsRoutes.post('/batch', async (req, res) => {
  try {
    const items = Array.isArray(req.body) ? req.body : (Array.isArray(req.body?.items) ? req.body.items : []);
    const saved = [];
    for (const item of items) {
      const row = await upsertYardReservationRow(item);
      if (row) saved.push(row);
    }
    invalidateLayoutSnapshotCache();
    return res.status(201).json(saved);
  } catch (err) {
    console.warn('[YardReservations] DB batch write error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

yardReservationsRoutes.delete('/slot', async (req, res) => {
  try {
    await ensureYardResTable();
    const blockCode = String(req.query.blockCode || req.body?.blockCode || '').trim().toUpperCase();
    const bay = parseInt(req.query.bay ?? req.body?.bay, 10);
    const rowNo = parseInt(req.query.row ?? req.body?.row, 10);
    const tier = parseInt(req.query.tier ?? req.body?.tier, 10);
    const contId = String(req.query.containerId || req.body?.containerId || '').trim().toUpperCase();

    if (contId && contId !== 'CONT' && contId !== 'CONT-40') {
      await sequelize.query(
        `DELETE FROM persistent_yard_reservations WHERE UPPER(container_no) = :contId OR UPPER(id) = :contId`,
        { replacements: { contId } }
      );
    }
    if (blockCode && !Number.isNaN(bay) && !Number.isNaN(rowNo) && !Number.isNaN(tier)) {
      await sequelize.query(
        `DELETE FROM persistent_yard_reservations WHERE UPPER(block_code) = :blockCode AND bay = :bay AND row_no = :rowNo AND tier = :tier`,
        { replacements: { blockCode, bay, rowNo, tier } }
      );
      await sequelize.query(`
        UPDATE yard_slots ys
        SET status = 'empty'
        FROM yard_blocks yb
        WHERE ys.block_id = yb.id
          AND UPPER(yb.code) = :blockCode
          AND ys.bay = :bay AND ys.row_no = :rowNo AND ys.tier = :tier
          AND ys.status::text = 'reserved'
          AND NOT EXISTS (SELECT 1 FROM container_positions cp WHERE cp.slot_id = ys.id AND cp.is_current = true);
      `, { replacements: { blockCode, bay, rowNo, tier } });
    }
    invalidateLayoutSnapshotCache();
    return res.json({ success: true });
  } catch (err) {
    console.warn('[YardReservations] DB slot delete error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

async function resetFreedReservedYardSlots(freedRows) {
  if (!Array.isArray(freedRows) || freedRows.length === 0) return;
  for (const row of freedRows) {
    const bCode = String(row.block_code || '').replace(/^Block\s*/i, '').trim().toUpperCase();
    const bay = parseInt(row.bay, 10);
    const rowNo = parseInt(row.row_no, 10);
    const tier = parseInt(row.tier, 10);
    if (!bCode || Number.isNaN(bay) || Number.isNaN(rowNo) || Number.isNaN(tier)) continue;
    await sequelize.query(`
      UPDATE yard_slots ys
      SET status = 'empty'
      FROM yard_blocks yb
      WHERE ys.block_id = yb.id
        AND UPPER(yb.code) = :bCode
        AND ys.bay = :bay AND ys.row_no = :rowNo AND ys.tier = :tier
        AND ys.status::text = 'reserved'
        AND NOT EXISTS (SELECT 1 FROM container_positions cp WHERE cp.slot_id = ys.id AND cp.is_current = true)
        AND NOT EXISTS (SELECT 1 FROM yard_slot_reservations ysr WHERE ysr.slot_id = ys.id AND ysr.reserved_to IS NULL);
    `, { replacements: { bCode, bay, rowNo, tier } });
  }
}

yardReservationsRoutes.delete('/container/:containerId', async (req, res) => {
  const key = (req.params.containerId || '').trim().toUpperCase();
  try {
    await ensureYardResTable();
    const [deleted] = await sequelize.query(
      `DELETE FROM persistent_yard_reservations WHERE UPPER(container_no) = :key OR UPPER(id) = :key RETURNING block_code, bay, row_no, tier`,
      { replacements: { key } }
    );
    await resetFreedReservedYardSlots(deleted);
    invalidateLayoutSnapshotCache();
    return res.json({ success: true });
  } catch (err) {
    console.warn('[YardReservations] DB delete error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

yardReservationsRoutes.delete('/:posId', async (req, res) => {
  try {
    await ensureYardResTable();
    const [deleted] = await sequelize.query(
      `DELETE FROM persistent_yard_reservations WHERE id = :id OR data->>'posId' = :id RETURNING block_code, bay, row_no, tier`,
      { replacements: { id: req.params.posId } }
    );
    await resetFreedReservedYardSlots(deleted);
    invalidateLayoutSnapshotCache();
    return res.json({ success: true });
  } catch (err) {
    console.warn('[YardReservations] DB delete error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

yardReservationsRoutes.delete('/', async (_req, res) => {
  try {
    await ensureYardResTable();
    const [deleted] = await sequelize.query(
      `DELETE FROM persistent_yard_reservations RETURNING block_code, bay, row_no, tier`
    );
    await resetFreedReservedYardSlots(deleted);
    invalidateLayoutSnapshotCache();
    return res.json({ success: true });
  } catch (err) {
    console.warn('[YardReservations] DB clear error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// Shared operational state stored in PostgreSQL (replaces browser localStorage for cross-device sync)
const appStateRoutes = Router();
let appStateTableReady = null;
const ensureAppStateTable = () => {
  if (!appStateTableReady) {
    appStateTableReady = sequelize.query(`
      CREATE TABLE IF NOT EXISTS app_shared_state (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).catch((err) => {
      appStateTableReady = null;
      console.warn('[AppState] ensure table warning:', err.message);
    });
  }
  return appStateTableReady;
};

appStateRoutes.get('/', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await ensureAppStateTable();
    const [rows] = await sequelize.query(`SELECT key, value FROM app_shared_state`);
    const result = {};
    for (const row of rows || []) {
      result[row.key] = row.value;
    }
    return res.json({ success: true, data: result });
  } catch (err) {
    console.warn('[AppState] DB read all error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

appStateRoutes.get('/:key', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await ensureAppStateTable();
    const [rows] = await sequelize.query(`SELECT value FROM app_shared_state WHERE key = :key`, {
      replacements: { key: req.params.key },
    });
    return res.json({ success: true, data: rows?.[0]?.value ?? null });
  } catch (err) {
    console.warn('[AppState] DB read key error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

appStateRoutes.put('/:key', async (req, res) => {
  try {
    await ensureAppStateTable();
    const value = req.body && Object.prototype.hasOwnProperty.call(req.body, 'value') ? req.body.value : req.body;
    await sequelize.query(`
      INSERT INTO app_shared_state (key, value, updated_at)
      VALUES (:key, :value::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET
        value = EXCLUDED.value,
        updated_at = NOW();
    `, {
      replacements: {
        key: req.params.key,
        value: JSON.stringify(value ?? null),
      },
    });
    return res.json({ success: true, key: req.params.key });
  } catch (err) {
    console.warn('[AppState] DB write key error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

appStateRoutes.delete('/:key', async (req, res) => {
  try {
    await ensureAppStateTable();
    await sequelize.query(`DELETE FROM app_shared_state WHERE key = :key`, {
      replacements: { key: req.params.key },
    });
    return res.json({ success: true });
  } catch (err) {
    console.warn('[AppState] DB delete key error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

appStateRoutes.delete('/', async (_req, res) => {
  try {
    await ensureAppStateTable();
    await sequelize.query(`DELETE FROM app_shared_state`);
    return res.json({ success: true });
  } catch (err) {
    console.warn('[AppState] DB clear error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

/** This catalog is the single source used by Express and OpenAPI discovery. */
const mountedRouters = [
  { prefix: '/', tag: 'System', secured: false, router: systemRoutes },
  { prefix: '/api/app-state', tag: 'Shared App State', secured: false, router: appStateRoutes },
  { prefix: '/app-state', tag: 'Shared App State Direct', secured: false, router: appStateRoutes },
  { prefix: '/api/yard-reservations', tag: 'Yard Reservations', secured: false, router: yardReservationsRoutes },
  { prefix: '/yard-reservations', tag: 'Yard Reservations Direct', secured: false, router: yardReservationsRoutes },
  { prefix: '/api/auth', tag: 'Auth', secured: false, router: authRoutes },
  { prefix: '/auth', tag: 'Auth Direct', secured: false, router: authRoutes },
  { prefix: '/api/gate', tag: 'Gate IoT', secured: false, router: gateIotRoutes },
  { prefix: '/gate', tag: 'Gate IoT Direct', secured: false, router: gateIotRoutes },
  { prefix: '/api/shipping-line', tag: 'Shipping Line', secured: false, router: shippingLineRoutes },
  { prefix: '/shipping-line', tag: 'Shipping Line Direct', secured: false, router: shippingLineRoutes },
  { prefix: '/api/import-documents', tag: 'Import Documents', secured: false, router: importDocumentsRoutes },
  { prefix: '/api/bl-imports', tag: 'BL Imports', secured: false, router: blImportRoutes },
  { prefix: '/import-documents', tag: 'Import Documents Direct', secured: false, router: importDocumentsRoutes },
  { prefix: '/bl-imports', tag: 'BL Imports Direct', secured: false, router: blImportRoutes },
  { prefix: '/api/cargo-notifications', tag: 'Cargo Notifications', secured: false, router: cargoNotificationRoutes },
  { prefix: '/cargo-notifications', tag: 'Cargo Notifications Direct', secured: false, router: cargoNotificationRoutes },
  { prefix: '/api/driver-bookings', tag: 'Driver Bookings', secured: true, router: driverBookingRoutes },
  { prefix: '/driver-bookings', tag: 'Driver Bookings Direct', secured: true, router: driverBookingRoutes },
  { prefix: '/api/carrier-billing', tag: 'Carrier Billing', secured: true, router: require('./modules/carrier-billing/billing.routes') },
  { prefix: '/api/booking-dispatch', tag: 'Booking Dispatch', secured: true, router: dispatchRoutes },
  { prefix: '/booking-dispatch', tag: 'Booking Dispatch Direct', secured: true, router: dispatchRoutes },
  { prefix: '/api/users', tag: 'Users', secured: true, router: usersRoutes },
  { prefix: '/users', tag: 'Users Direct', secured: true, router: usersRoutes },
  { prefix: '/api/yard', tag: 'Yard Operations', secured: true, router: yardRoutes },
  { prefix: '/yard', tag: 'Yard Operations Direct', secured: true, router: yardRoutes },
  { prefix: '/api/admin', tag: 'Administrator', secured: true, router: adminRoutes },
  { prefix: '/admin', tag: 'Administrator Direct', secured: true, router: adminRoutes },
  { prefix: '/api/dispatcher', tag: 'Dispatcher Overview', secured: true, router: dispatcherRoutes },
  { prefix: '/dispatcher', tag: 'Dispatcher Overview Direct', secured: true, router: dispatcherRoutes },
  { prefix: '/api/gate-overview', tag: 'Gate Overview', secured: true, router: gateOverviewRoutes },
  { prefix: '/gate-overview', tag: 'Gate Overview Direct', secured: true, router: gateOverviewRoutes },
  { prefix: '/api/ai', tag: 'Enterprise AI Vision', secured: true, router: aiVisionRoutes },
  { prefix: '/ai', tag: 'Enterprise AI Vision Direct', secured: true, router: aiVisionRoutes },
  { prefix: '/api', tag: 'Gate Damage Inspection', secured: true, router: damageInspectionRoutes },
  { prefix: '/api', tag: 'ePort AI Document Check', secured: true, router: eportDocCheckRoutes },
  { prefix: '/api', tag: 'Transport Trips', secured: true, router: tripsRoutes },
  { prefix: '/api', tag: 'RBAC Demo', secured: true, router: protectedRoutes },
];

module.exports = { mountedRouters };
