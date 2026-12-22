"use strict";

const referenceLayout = require("../../../node-core/src/shared/yard/reference-layout.json");
const terminalPlan = require("../../../node-core/src/shared/yard/tien-sa-plan.json");

// Codes are matched exactly. A numbered physical block is not silently treated as
// a bay of another block; missing reference positions remain unconfigured.
function deduplicatePhysicalSlots(snapshot) {
  const physical = new Map(snapshot.slots.filter(s => s.physicalPositionId && s.containerNumber)
    .map(s => [String(s.containerNumber).trim().toUpperCase(), s.id]));
  snapshot.slots = snapshot.slots.map(s => {
    const key = String(s.containerNumber || s.reservedContainerNumber || '').trim().toUpperCase();
    if (!s.physicalPositionId && physical.has(key) && physical.get(key) !== s.id) {
      return {...s,status:'empty',containerId:null,containerNumber:null,reservedContainerNumber:null,bookingCode:null,vehiclePlate:null,driverName:null};
    }
    return s;
  });
  return snapshot;
}

function positionKey(slot) {
  return `${slot.block}:${Number(slot.bay)}:${Number(slot.row)}`;
}

function buildLayoutSnapshot(rows, generatedAt = new Date().toISOString()) {
  const currentDesign = rows[0]?.drawingVersion === terminalPlan.version;
  const positions = new Set(
    referenceLayout.areas.flatMap((area) =>
      area.rows.map((row) => `${area.zone}:${area.bay}:${row}`),
    ),
  );
  const blocks = new Map();
  const slots = [];
  for (const row of rows) {
    if (!blocks.has(row.block))
      blocks.set(row.block, {
        id: row.blockId,
        code: row.block,
        name: row.blockName,
      });
    if (!row.id) continue;
    const isGatedOut = row.isGatedOut === 1 || row.isGatedOut === true;
    const isOccupiedOrReserved = !isGatedOut && (row.status === 'occupied' || row.status === 'reserved' || row.status === 'in_yard');
    const containerNumber = isOccupiedOrReserved ? (row.containerNumber || row.reservedContainerNumber || null) : null;
    const containerId = (isOccupiedOrReserved && containerNumber)
      ? (row.containerId || null)
      : null;
    const finalStatus = isGatedOut ? 'empty' : (row.status === 'maintenance' ? 'maintenance' : (row.status === 'reserved' || (isOccupiedOrReserved && containerNumber) ? row.status : 'empty'));

    slots.push({
      id: row.id,
      blockId: row.blockId,
      block: row.block,
      bay: Number(row.bay),
      row: Number(row.row),
      tier: Number(row.tier),
      status: finalStatus,
      containerId: containerId,
      containerNumber: containerNumber,
      physicalPositionId: row.physicalPositionId || null,
      moduleStart: row.moduleStart == null ? null : Number(row.moduleStart),
      moduleSpan: row.moduleSpan == null ? null : Number(row.moduleSpan),
      containerLengthFt:
        row.containerLengthFt == null ? null : Number(row.containerLengthFt),
      hasReeferPlug: row.hasReeferPlug === true,
      reservedContainerNumber: isOccupiedOrReserved ? (row.reservedContainerNumber || null) : null,
      bookingCode: isOccupiedOrReserved ? (row.bookingCode || null) : null,
      vehiclePlate: isOccupiedOrReserved ? (row.vehiclePlate || null) : null,
      driverName: isOccupiedOrReserved ? (row.driverName || null) : null,
      company: isOccupiedOrReserved ? (row.company || null) : null,
      sealNumber: isOccupiedOrReserved ? (row.sealNumber || null) : null,
      operationType: isOccupiedOrReserved ? (row.operationType || null) : null,
      equipmentCode: isOccupiedOrReserved ? (row.equipmentCode || null) : null,
      operatorName: isOccupiedOrReserved ? (row.operatorName || null) : null,
      notes: isOccupiedOrReserved ? (row.notes || null) : null,
      mapped: currentDesign
        ? terminalPlan.areas.some(
            (a) =>
              a.code === row.block &&
              Number(row.bay) > 0 &&
              Number(row.bay) < a.planning.bayModules * 2 &&
              Number(row.row) > 0 &&
              Number(row.row) <= a.planning.rows &&
              Number(row.tier) > 0 &&
              Number(row.tier) <= a.planning.tiers,
          )
        : positions.has(positionKey(row)),
    });
  }
  return {
    referenceLayout: {
      ...referenceLayout,
      status:
        rows[0]?.drawingVersion === referenceLayout.version
          ? "active"
          : "proposed",
    },
    terminalPlan: currentDesign ? { version: terminalPlan.version } : null,
    generatedAt,
    blocks: [...blocks.values()],
    slots,
    unmappedSlotCount: slots.filter((slot) => !slot.mapped).length,
  };
}

async function getLayoutSnapshot() {
  const { sequelize } = require("../../config/database");
  // One statement gives consistent occupancy and physical container positions.
  // JIT của Postgres tốn ~2.7s biên dịch cho câu truy vấn này (chạy thật chỉ ~0.7s) nên tắt cho riêng transaction này.
  const [rows] = await sequelize.transaction(async (transaction) => {
    await sequelize.query('SET LOCAL jit = off', { transaction });
    return sequelize.query(`
    WITH active_tasks AS (
      SELECT DISTINCT ON (loc_key) *
        FROM (
          SELECT t.*, upper(m[1]) || '|' || m[2]::int || '|' || m[3]::int || '|' || m[4]::int AS loc_key
            FROM yard_tasks t,
                 LATERAL regexp_match(trim(t."ToLocation"), '^(.+?)[.-]([0-9]+)[.-]([0-9]+)[.-]([0-9]+)$') AS m
           WHERE (t."IsDeleted" IS NOT TRUE OR t."IsDeleted" IS NULL)
             AND lower(t."Status") NOT IN ('gatedout','cancelled','canceled','completed')
        ) x
       ORDER BY loc_key, "CreatedAt" DESC
    ), container_booking AS (
      SELECT DISTINCT ON (bc.container_id) bc.container_id, b.booking_code, b.vehicle_plate, b.driver_name, b.carrier_id, b.status AS booking_status
        FROM booking_containers bc JOIN bookings b ON b.id = bc.booking_id
       ORDER BY bc.container_id, b.created_at DESC
    )
    SELECT yb.id AS "blockId", yb.code AS block, yb.name AS "blockName",
      ys.id, ys.bay, ys.row_no AS row, ys.tier,
      COALESCE(
        CASE WHEN gor.is_gated_out IS NOT NULL THEN 'empty' END,
        CASE WHEN cp.container_id IS NOT NULL THEN 'occupied' END,
        CASE WHEN pyr.status IS NOT NULL THEN pyr.status END,
        CASE WHEN ysr.reservation_id IS NOT NULL THEN (CASE WHEN ys.status::text = 'occupied' THEN 'occupied' ELSE 'reserved' END) END,
        ys.status::text
      ) AS status,
      ys.module_start AS "moduleStart",ys.module_span AS "moduleSpan",ys.container_length_ft AS "containerLengthFt",
      ys.has_reefer_plug AS "hasReeferPlug",
      cp.container_id AS "containerId", cp.position_id AS "physicalPositionId",
      COALESCE(
        c.container_no,
        yt."ContainerNo",
        pyr.container_no,
        ysr.container_no
      ) AS "containerNumber",
      COALESCE(
        pyr.container_no,
        ysr.container_no,
        yt."ContainerNo"
      ) AS "reservedContainerNumber",
      COALESCE(pyr.booking_code, bk.booking_code, yt."TaskCode") AS "bookingCode",
      COALESCE(bk.vehicle_plate, yt."VehiclePlate") AS "vehiclePlate",
      COALESCE(bk.driver_name, yt."DriverName") AS "driverName",
      COALESCE(carr.company_name, yt."OperationType") AS "company",
      COALESCE(c.seal_no, yt."ExpectedSealNo", yt."ActualSealNo") AS "sealNumber",
      yt."OperationType" AS "operationType",
      yt."EquipmentCode" AS "equipmentCode",
      yt."OperatorName" AS "operatorName",
      yt."Notes" AS "notes",
      gor.is_gated_out AS "isGatedOut",
      (SELECT map_data->'layout'->>'drawingVersion' FROM smart_yard_maps WHERE is_active=true ORDER BY updated_at DESC LIMIT 1) AS "drawingVersion"
    FROM yard_blocks yb
    LEFT JOIN yard_slots ys ON ys.block_id=yb.id
    LEFT JOIN LATERAL (
      SELECT container_no, booking_code, status
      FROM persistent_yard_reservations
      WHERE (block_code=yb.code OR block_code=REPLACE(yb.code, 'Block ', ''))
        AND bay=ys.bay AND row_no=ys.row_no AND tier=ys.tier
      ORDER BY updated_at DESC LIMIT 1
    ) pyr ON true
    LEFT JOIN LATERAL (
      SELECT rc.container_no, r.id AS reservation_id
      FROM yard_slot_reservations r
      JOIN containers rc ON rc.id=r.container_id
      WHERE r.slot_id=ys.id AND r.reserved_to IS NULL
      ORDER BY r.reserved_from DESC LIMIT 1
    ) ysr ON true
    LEFT JOIN LATERAL (
      SELECT container_id,id AS position_id FROM container_positions
      WHERE slot_id=ys.id AND is_current=true ORDER BY placed_at DESC LIMIT 1
    ) cp ON true
    LEFT JOIN containers c ON c.id=cp.container_id
    -- Lệnh bãi đang mở: chuẩn hóa vị trí đích một lần (KHỐI|bay|row|tier) rồi nối theo ô,
    -- thay vì quét toàn bộ yard_tasks và ghép chuỗi cho từng ô (chậm ~2s với ~9.000 ô)
    LEFT JOIN active_tasks yt
      ON yt.loc_key = upper(yb.code) || '|' || ys.bay::int || '|' || ys.row_no::int || '|' || ys.tier::int
    LEFT JOIN LATERAL (
      SELECT 1 AS is_gated_out
      FROM yard_gate_out_requests ygr
      WHERE UPPER(TRIM(ygr.container_id)) = UPPER(TRIM(COALESCE(c.container_no, yt."ContainerNo", pyr.container_no, ysr.container_no)))
        AND (ygr.status = 'COMPLETED' OR ygr.flow_step >= 5)
        -- Chiều xuất (dropoff): container ở lại bãi, chỉ xe rỗng ra cổng nên ô vẫn có container.
        AND NOT EXISTS (SELECT 1 FROM bookings bk2 WHERE bk2.booking_code = ygr.booking_code AND bk2.booking_type::text = 'dropoff')
      LIMIT 1
    ) gor ON true
    -- Booking mới nhất của container đang nằm ở ô (tính một lần cho mọi container)
    LEFT JOIN container_booking bk ON bk.container_id = c.id
    LEFT JOIN carriers carr ON carr.id = bk.carrier_id
    WHERE yb.is_active=true
    ORDER BY yb.code,ys.bay,ys.row_no,ys.tier`, { transaction });
  });
  const snapshot = buildLayoutSnapshot(rows);

  // Bảo đảm 100% vị trí đặt chỗ trong persistent_yard_reservations (kể cả bay lẻ 20ft chưa tách dòng trong yard_slots)
  // đều xuất hiện trực tiếp trong snapshot trả về từ PostgreSQL.
  try {
    const [pyrRows] = await sequelize.query(`
      SELECT id, container_no, booking_code, block_code, bay, row_no, tier, size, status, data
      FROM persistent_yard_reservations
      ORDER BY updated_at DESC
    `);
    const existingKeys = new Set(
      snapshot.slots.map((s) => `${String(s.block || '').toUpperCase()}:${Number(s.bay)}:${Number(s.row)}:${Number(s.tier)}`)
    );
    const blockByCode = new Map(snapshot.blocks.map((b) => [String(b.code || '').toUpperCase(), b]));
    for (const p of pyrRows || []) {
      const bCode = String(p.block_code || '').replace(/^Block\s*/i, '').trim().toUpperCase();
      const bay = Number(p.bay);
      const row = Number(p.row_no);
      const tier = Number(p.tier) || 1;
      if (!bCode || !bay || !row) continue;
      const key = `${bCode}:${bay}:${row}:${tier}`;
      if (existingKeys.has(key)) continue;
      const blockInfo = blockByCode.get(bCode);
      const sizeFt = bay % 2 !== 0 ? 20 : (Number(p.size) === 20 ? 20 : 40);
      const moduleSpan = sizeFt === 20 ? 1 : 2;
      const moduleStart = sizeFt === 20 ? Math.floor((bay - 1) / 2) + 1 : Math.floor(bay / 2);
      const st = String(p.status || 'reserved').toLowerCase();
      snapshot.slots.push({
        id: `pyr-${p.id}`,
        blockId: blockInfo?.id || null,
        block: bCode,
        bay,
        row,
        tier,
        status: st === 'in_yard' ? 'occupied' : st,
        containerId: st === 'in_yard' || st === 'occupied' ? `res-${p.id}` : null,
        containerNumber: p.container_no || null,
        moduleStart,
        moduleSpan,
        containerLengthFt: sizeFt,
        hasReeferPlug: bCode.startsWith('D'),
        reservedContainerNumber: p.container_no || null,
        bookingCode: p.booking_code || null,
        vehiclePlate: p.data?.vehiclePlate || p.data?.licensePlate || null,
        driverName: p.data?.driverName || null,
        company: p.data?.company || null,
        sealNumber: p.data?.sealNumber || null,
        operationType: null,
        equipmentCode: null,
        operatorName: null,
        notes: p.data?.allocationReason || null,
        mapped: true,
      });
      existingKeys.add(key);
    }
  } catch (err) {
    console.warn('[YardLayout] persistent_yard_reservations merge warning:', err.message);
  }

  return deduplicatePhysicalSlots(snapshot);
}

// Snapshot khá nặng (nhiều LATERAL JOIN trên DB từ xa) nên các màn hình chỉ đọc dùng bản cache ngắn hạn,
// các request đồng thời dùng chung 1 lần truy vấn.
const SNAPSHOT_TTL_MS = 15 * 1000;
let snapshotCache = null;
let snapshotCachedAt = 0;
let snapshotInFlight = null;

function getLayoutSnapshotCached(ttlMs = SNAPSHOT_TTL_MS) {
  if (snapshotCache && Date.now() - snapshotCachedAt < ttlMs) return Promise.resolve(snapshotCache);
  if (!snapshotInFlight) {
    snapshotInFlight = getLayoutSnapshot()
      .then((snap) => { snapshotCache = snap; snapshotCachedAt = Date.now(); return snap; })
      .finally(() => { snapshotInFlight = null; });
  }
  return snapshotInFlight;
}

function invalidateLayoutSnapshotCache() {
  snapshotCache = null;
  snapshotCachedAt = 0;
  layoutBodyCache = null;
}

// Phản hồi GET /yard/layout: ~8.800 ô nhưng chỉ vài trăm ô có hàng, mỗi ô trống mang ~15 trường null
// làm JSON ~4,5 MB. Bỏ các trường null (client đọc như undefined) và chuỗi hóa một lần cho mọi request
// đến trong vòng LAYOUT_BODY_TTL_MS (gom các màn hình mở cùng lúc), dữ liệu vẫn gần như thời gian thực.
const LAYOUT_BODY_TTL_MS = 3 * 1000;
let layoutBodyCache = null;
let layoutBodyInFlight = null;

function compactLayoutSnapshot(snapshot) {
  return {
    ...snapshot,
    slots: snapshot.slots.map((slot) => {
      const out = {};
      for (const key in slot) if (slot[key] !== null && slot[key] !== undefined) out[key] = slot[key];
      return out;
    }),
  };
}

function getLayoutResponseBody() {
  if (layoutBodyCache && Date.now() - layoutBodyCache.at < LAYOUT_BODY_TTL_MS) return Promise.resolve(layoutBodyCache.body);
  if (!layoutBodyInFlight) {
    layoutBodyInFlight = getLayoutSnapshot()
      .then((snap) => {
        snapshotCache = snap;
        snapshotCachedAt = Date.now();
        const body = JSON.stringify({ success: true, data: compactLayoutSnapshot(snap) });
        layoutBodyCache = { body, at: Date.now() };
        return body;
      })
      .finally(() => { layoutBodyInFlight = null; });
  }
  return layoutBodyInFlight;
}

function blockDirectory(snapshot) {
  return snapshot.blocks.map((block) => {
    const slots = snapshot.slots.filter((slot) => slot.block === block.code);
    return {
      id: block.id,
      blockCode: block.code,
      description: block.name,
      slots,
      maxBays: Math.max(0, ...slots.map((slot) => slot.bay)),
      maxRows: Math.max(0, ...slots.map((slot) => slot.row)),
      maxTiers: Math.max(0, ...slots.map((slot) => slot.tier)),
    };
  });
}
module.exports = {
  referenceLayout,
  buildLayoutSnapshot,
  deduplicatePhysicalSlots,
  getLayoutSnapshot,
  getLayoutSnapshotCached,
  invalidateLayoutSnapshotCache,
  compactLayoutSnapshot,
  getLayoutResponseBody,
  blockDirectory,
};
