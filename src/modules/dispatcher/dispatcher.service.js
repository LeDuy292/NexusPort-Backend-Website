'use strict';

/**
 * Số liệu thật cho trang tổng quan Dispatcher: lệnh bãi, phương tiện, thiết bị, công suất bãi, sự cố.
 * Mọi con số truy vấn trực tiếp từ database (không có dữ liệu mẫu).
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');

const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const safe = async (promise, fallback) => { try { return await promise; } catch (err) { console.warn('[Dispatcher] Truy vấn lỗi:', err.message); return fallback; } };
const TZ = 'Asia/Ho_Chi_Minh';

// Physical presence follows completed gate passages. Booking completion can happen
// at the yard before the truck actually leaves through the gate.
const IN_PORT_BOOKING = `EXISTS (
  SELECT 1 FROM gate_transactions gin
   WHERE gin.booking_id = b.id AND gin.gate_type = 'gate_in' AND gin.status = 'completed'
     AND NOT EXISTS (
       SELECT 1 FROM gate_transactions gout
        WHERE gout.booking_id = b.id AND gout.gate_type = 'gate_out' AND gout.status = 'completed'
          AND gout.checked_at >= gin.checked_at
     )
)`;


async function getOverview() {
  const [taskStatus, taskQueue, recentDone, equipment, blocks, vehicles, arrivals, incidents, gateToday, bookingsToday, conflicts] = await Promise.all([
    safe(run(`SELECT "Status" AS status, count(*)::int AS n FROM yard_tasks WHERE "IsDeleted" = false GROUP BY 1`), []),
    safe(run(`SELECT "Id" AS id, "TaskCode" AS code, "OperationType" AS type, "ContainerNo" AS container, "ContainerType" AS "containerType",
                     "FromLocation" AS "from", "ToLocation" AS "to", "BlockCode" AS block, "Priority" AS priority, "Status" AS status,
                     "EquipmentCode" AS equipment, "OperatorName" AS operator, "VehiclePlate" AS plate, "DriverName" AS driver,
                     "DueTime" AS "dueTime", "CreatedAt" AS "createdAt"
                FROM yard_tasks
               WHERE "IsDeleted" = false AND "Status" NOT IN ('Completed', 'Cancelled', 'Done', 'Failed')
               ORDER BY CASE "Priority" WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, "DueTime" NULLS LAST, "CreatedAt" LIMIT 8`), []),
    safe(run(`SELECT "TaskCode" AS code, "OperationType" AS type, "ContainerNo" AS container, "CompletedLocation" AS location, "EquipmentCode" AS equipment,
                     COALESCE("EndTime", "UpdatedAt") AS "doneAt"
                FROM yard_tasks WHERE "IsDeleted" = false AND "Status" IN ('Completed', 'Done')
               ORDER BY COALESCE("EndTime", "UpdatedAt") DESC NULLS LAST LIMIT 6`), []),
    safe(run(`SELECT "Id" AS id, "EquipmentCode" AS code, "Name" AS name, "EquipmentType" AS type, "BlockCode" AS block, "Status" AS status, "OperatorName" AS operator
                FROM "Equipments" WHERE "IsDeleted" = false ORDER BY "EquipmentType", "EquipmentCode"`), []),
    safe(run(`SELECT yb.code AS block, COALESCE(yb.is_reefer_area, false) AS reefer, count(ys.id)::int AS total,
                     count(*) FILTER (WHERE ys.status::text IN ('occupied', 'reserved'))::int AS used,
                     count(*) FILTER (WHERE ys.status::text = 'occupied')::int AS occupied
                FROM yard_blocks yb LEFT JOIN yard_slots ys ON ys.block_id = yb.id GROUP BY yb.code, yb.is_reefer_area
               HAVING count(ys.id) > 0 ORDER BY yb.code`), []),
    safe(run(`SELECT b.id, b.booking_code AS code, b.booking_type::text AS type, b.status::text AS status, b.trip_status::text AS "tripStatus",
                     COALESCE(b.vehicle_plate, t.plate_number) AS plate, COALESCE(b.driver_name, d.full_name) AS driver, b.appointment_start AS "appointmentStart",
                     ca.company_name AS carrier
                FROM bookings b LEFT JOIN trucks t ON t.id = b.truck_id LEFT JOIN drivers d ON d.id = b.driver_id LEFT JOIN carriers ca ON ca.id = b.carrier_id
               WHERE ${IN_PORT_BOOKING} ORDER BY b.updated_at DESC LIMIT 10`), []),
    safe(run(`SELECT b.id, b.booking_code AS code, b.booking_type::text AS type, b.status::text AS status, COALESCE(b.vehicle_plate, t.plate_number) AS plate,
                     COALESCE(b.driver_name, d.full_name) AS driver, b.appointment_start AS "appointmentStart", ca.company_name AS carrier
                FROM bookings b LEFT JOIN trucks t ON t.id = b.truck_id LEFT JOIN drivers d ON d.id = b.driver_id LEFT JOIN carriers ca ON ca.id = b.carrier_id
               WHERE b.status::text IN ('approved', 'ready') AND b.appointment_start >= now() - interval '2 hours'
               ORDER BY b.appointment_start LIMIT 8`), []),
    safe(run(`SELECT id, code, incident_type AS type, severity, location, container_no AS container, status, reported_at AS "reportedAt"
                FROM yard_incident_reports WHERE status <> 'RESOLVED'
               ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, reported_at DESC LIMIT 6`), []),
    safe(run(`SELECT count(*) FILTER (WHERE gate_type = 'gate_in' AND status = 'completed')::int AS gate_in,
                     count(*) FILTER (WHERE gate_type = 'gate_out' AND status = 'completed')::int AS gate_out
                FROM gate_transactions WHERE (checked_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date`), [{ gate_in: 0, gate_out: 0 }]),
    safe(run(`SELECT count(*)::int AS n FROM bookings WHERE status::text IN ('approved', 'ready') AND (appointment_start AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date`), [{ n: 0 }]),
    safe(run(`SELECT count(*)::int AS n FROM yard_incident_reports WHERE status <> 'RESOLVED' AND details->>'kind' = 'SLOT_CONFLICT'`), [{ n: 0 }]),
  ]);

  const byStatus = Object.fromEntries(taskStatus.map((r) => [r.status, r.n]));
  const totalTasks = taskStatus.reduce((s, r) => s + r.n, 0);
  const completed = (byStatus.Completed || 0) + (byStatus.Done || 0);
  const closed = completed + (byStatus.Cancelled || 0) + (byStatus.Failed || 0);
  const inProgress = byStatus.InProgress || byStatus['In Progress'] || byStatus.Started || 0;

  const totalSlots = blocks.reduce((s, b) => s + b.total, 0);
  const usedSlots = blocks.reduce((s, b) => s + b.used, 0);
  const eq = { total: equipment.length, available: 0, working: 0, maintenance: 0 };
  equipment.forEach((e) => { if (eq[e.status] !== undefined) eq[e.status] += 1; });

  return {
    generatedAt: new Date().toISOString(),
    tasks: {
      total: totalTasks,
      open: totalTasks - closed,
      unstarted: totalTasks - closed - inProgress,
      inProgress,
      completed,
      byStatus: taskStatus,
      queue: taskQueue,
      recentDone,
      critical: taskQueue.filter((t) => t.priority === 'Critical').length,
    },
    vehicles: { inPort: vehicles.length, list: vehicles, arrivals, arrivalsToday: bookingsToday[0]?.n || 0 },
    gate: gateToday[0],
    equipment: { ...eq, list: equipment },
    yard: { totalSlots, usedSlots, utilization: totalSlots ? Math.round((usedSlots / totalSlots) * 100) : 0, blocks },
    incidents: { open: incidents.length, list: incidents },
    conflicts: conflicts[0]?.n || 0,
  };
}

function classifyTraffic(vehicleCount) {
  if (vehicleCount >= 9) return 'CONGESTED';
  if (vehicleCount >= 5) return 'HEAVY';
  if (vehicleCount >= 2) return 'MODERATE';
  return 'CLEAR';
}

function minutesAgo(ts) {
  if (!ts) return null;
  return Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
}

/**
 * Dữ liệu thật 100% cho trang Giám Sát Camera (Dispatcher / Admin):
 *  - Camera Cổng: từ bảng gates, gate_transactions hôm nay, bookings đang chờ / đã vào cổng, gate_verification_records.
 *  - Camera Khu Bãi (A/B/C/D): từ yard_blocks, yard_slots, yard_tasks đang chạy.
 *  - Camera Khu Xếp Dỡ / Cầu Tàu: từ Equipments hoạt động và tác nghiệp xếp dỡ.
 *  - Cảnh báo & Sự cố thật: từ yard_incident_reports chưa xử lý, lượt cổng bị chặn, và block mật độ cao.
 */
async function getCameraMonitoring() {
  const TODAY = `(now() AT TIME ZONE '${TZ}')::date`;

  const [
    gates,
    recentGateTx,
    checkedInBookings,
    waitingBookings,
    gateFailuresToday,
    yardZones,
    highDensityBlocks,
    activeYardTasks,
    equipments,
    openIncidents,
    recentIncidents,
  ] = await Promise.all([
    safe(run(`
      SELECT g.id, g.code, g.name, g.location, g.is_active AS "isActive",
             count(t.id) FILTER (WHERE t.gate_type = 'gate_in' AND t.status = 'completed')::int AS "gateInToday",
             count(t.id) FILTER (WHERE t.gate_type = 'gate_out' AND t.status = 'completed')::int AS "gateOutToday",
             count(t.id) FILTER (WHERE t.status = 'pending')::int AS "pendingToday",
             count(t.id) FILTER (WHERE t.status NOT IN ('completed', 'pending'))::int AS "blockedToday",
             max(t.checked_at) AS "lastActivityAt"
        FROM gates g
        LEFT JOIN gate_transactions t
          ON t.gate_id = g.id AND (t.checked_at AT TIME ZONE '${TZ}')::date = ${TODAY}
       GROUP BY g.id
       ORDER BY g.code
    `), []),
    safe(run(`
      SELECT t.id, t.gate_id AS "gateId", g.code AS "gateCode", t.gate_type::text AS "gateType",
             t.status::text AS status, t.plate_number_detected AS plate, t.container_number AS container,
             t.checked_at AS "checkedAt", t.block_reason AS "blockReason",
             b.booking_code AS "bookingCode", COALESCE(b.driver_name, d.full_name) AS driver
        FROM gate_transactions t
        LEFT JOIN gates g ON g.id = t.gate_id
        LEFT JOIN bookings b ON b.id = t.booking_id
        LEFT JOIN drivers d ON d.id = COALESCE(t.driver_id, b.driver_id)
       ORDER BY t.checked_at DESC NULLS LAST
       LIMIT 30
    `), []),
    safe(run(`
      SELECT b.id, b.booking_code AS "bookingCode", b.booking_type::text AS type,
             COALESCE(b.vehicle_plate, tr.plate_number) AS plate,
             COALESCE(b.driver_name, d.full_name) AS driver,
             b.updated_at AS "updatedAt",
             (SELECT string_agg(c.container_no, ', ')
                FROM booking_containers bc JOIN containers c ON c.id = bc.container_id
               WHERE bc.booking_id = b.id) AS container
        FROM bookings b
        LEFT JOIN trucks tr ON tr.id = b.truck_id
        LEFT JOIN drivers d ON d.id = b.driver_id
       WHERE ${IN_PORT_BOOKING}
       ORDER BY b.updated_at DESC
       LIMIT 20
    `), []),
    safe(run(`
      SELECT b.id, b.booking_code AS "bookingCode", b.booking_type::text AS type, b.status::text AS status,
             COALESCE(b.vehicle_plate, tr.plate_number) AS plate,
             COALESCE(b.driver_name, d.full_name) AS driver,
             b.appointment_start AS "appointmentStart",
             (SELECT string_agg(c.container_no, ', ')
                FROM booking_containers bc JOIN containers c ON c.id = bc.container_id
               WHERE bc.booking_id = b.id) AS container
        FROM bookings b
        LEFT JOIN trucks tr ON tr.id = b.truck_id
        LEFT JOIN drivers d ON d.id = b.driver_id
       WHERE b.status::text IN ('approved', 'ready')
         AND b.appointment_end >= now() - interval '2 hours'
         AND b.appointment_start <= now() + interval '12 hours'
       ORDER BY b.appointment_start ASC
       LIMIT 20
    `), []),
    safe(run(`
      SELECT id, gate_code AS "gateCode", status::text AS status, failure_reason AS reason,
             verified_at AS "verifiedAt", COALESCE(vehicle_plate, detected_plate) AS plate
        FROM gate_verification_records
       WHERE status::text !~* '^(pass|success|ok|verified|completed)'
         AND (verified_at AT TIME ZONE '${TZ}')::date = ${TODAY}
       ORDER BY verified_at DESC
       LIMIT 8
    `), []),
    safe(run(`
      SELECT LEFT(yb.code, 1) AS "zoneKey",
             count(DISTINCT yb.id)::int AS "blockCount",
             count(ys.id)::int AS "totalSlots",
             count(ys.id) FILTER (WHERE ys.status::text = 'occupied')::int AS "occupiedSlots",
             count(ys.id) FILTER (WHERE ys.status::text = 'reserved')::int AS "reservedSlots",
             bool_or(COALESCE(yb.is_reefer_area, false)) AS "hasReefer"
        FROM yard_blocks yb
        LEFT JOIN yard_slots ys ON ys.block_id = yb.id
       WHERE yb.is_active = true AND LEFT(yb.code, 1) IN ('A', 'B', 'C', 'D')
       GROUP BY LEFT(yb.code, 1)
       ORDER BY LEFT(yb.code, 1)
    `), []),
    safe(run(`
      SELECT yb.code AS block, LEFT(yb.code, 1) AS "zoneKey",
             count(ys.id)::int AS total,
             count(ys.id) FILTER (WHERE ys.status::text = 'occupied')::int AS occupied
        FROM yard_blocks yb
        JOIN yard_slots ys ON ys.block_id = yb.id
       WHERE yb.is_active = true
       GROUP BY yb.code
      HAVING count(ys.id) > 0 AND (count(ys.id) FILTER (WHERE ys.status::text = 'occupied')::float / count(ys.id)) >= 0.75
       ORDER BY (count(ys.id) FILTER (WHERE ys.status::text = 'occupied')::float / count(ys.id)) DESC
       LIMIT 5
    `), []),
    safe(run(`
      SELECT "Id" AS id, "TaskCode" AS code, "OperationType" AS type, "ContainerNo" AS container,
             "BlockCode" AS block, "Status" AS status, "EquipmentCode" AS equipment,
             "VehiclePlate" AS plate, "DriverName" AS driver, "UpdatedAt" AS "updatedAt"
        FROM yard_tasks
       WHERE "IsDeleted" = false
         AND "Status" NOT IN ('Completed', 'Cancelled', 'Done', 'Failed', 'GatedOut')
       ORDER BY "UpdatedAt" DESC NULLS LAST
       LIMIT 30
    `), []),
    safe(run(`
      SELECT "Id" AS id, "EquipmentCode" AS code, "Name" AS name, "EquipmentType" AS type,
             "BlockCode" AS block, "Status" AS status, "OperatorName" AS operator
        FROM "Equipments"
       WHERE "IsDeleted" = false
       ORDER BY "EquipmentType", "EquipmentCode"
    `), []),
    safe(run(`
      SELECT id, code, incident_type AS type, severity, location, container_no AS container,
             description, status, reported_by_name AS "reportedBy", reported_at AS "reportedAt"
        FROM yard_incident_reports
       WHERE status <> 'RESOLVED'
       ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
                reported_at DESC
       LIMIT 12
    `), []),
    safe(run(`
      SELECT id, code, incident_type AS type, severity, location, container_no AS container,
             description, status, reported_by_name AS "reportedBy", reported_at AS "reportedAt"
        FROM yard_incident_reports
       ORDER BY reported_at DESC
       LIMIT 15
    `), []),
  ]);

  const cameras = [];
  const alerts = [];

  // 1. Camera Cổng (từ bảng gates thật)
  const gateList = gates.length > 0 ? gates : [
    { id: 'gate-in', code: 'GATE-01', name: 'Cổng vào', location: 'Khu vực cổng phía Bắc', isActive: true, gateInToday: 0, gateOutToday: 0, pendingToday: 0, blockedToday: 0, lastActivityAt: null },
    { id: 'gate-out', code: 'GATE-02', name: 'Cổng ra', location: 'Khu vực cổng phía Nam', isActive: true, gateInToday: 0, gateOutToday: 0, pendingToday: 0, blockedToday: 0, lastActivityAt: null },
  ];

  gateList.forEach((g, idx) => {
    const isOut = String(g.code || '').toUpperCase().includes('02') || String(g.name || '').toLowerCase().includes('ra');
    const lane = isOut ? 'OUT' : 'IN';
    const camId = `CAM-${String(g.code || `GATE-0${idx + 1}`).toUpperCase()}`;

    const txForGate = recentGateTx.filter((t) =>
      t.gateId === g.id ||
      String(t.gateCode || '').toUpperCase() === String(g.code || '').toUpperCase() ||
      (isOut ? t.gateType === 'gate_out' : t.gateType === 'gate_in')
    );
    const latestTx = txForGate[0] || null;

    const detectedMap = new Map();
    const relevantBookings = isOut ? checkedInBookings : waitingBookings;
    for (const b of relevantBookings.slice(0, 6)) {
      const key = b.plate || b.bookingCode;
      if (!key || detectedMap.has(key)) continue;
      detectedMap.set(key, {
        id: b.bookingCode,
        plate: b.plate || 'Chưa gắn biển số',
        driver: b.driver || 'Chưa gán tài xế',
        status: isOut ? 'IN_PORT' : 'WAITING_GATE',
        task: b.type === 'pickup' ? 'Lấy container' : 'Hạ container',
        container: b.container || '—',
        gateBooking: b.bookingCode,
        bookingStatus: isOut ? 'VERIFIED' : 'PENDING',
      });
    }
    for (const t of txForGate.slice(0, 5)) {
      const key = t.plate || t.bookingCode || t.id;
      if (!key || detectedMap.has(key)) continue;
      detectedMap.set(key, {
        id: t.bookingCode || `TX-${String(t.id).slice(0, 6).toUpperCase()}`,
        plate: t.plate || '—',
        driver: t.driver || '—',
        status: t.status === 'completed' ? 'COMPLETED' : 'BLOCKED',
        task: t.gateType === 'gate_out' ? 'Gate-Out' : 'Gate-In',
        container: t.container || '—',
        gateBooking: t.bookingCode || null,
        bookingStatus: t.status === 'completed' ? 'VERIFIED' : 'PENDING',
      });
    }
    const detectedVehicles = Array.from(detectedMap.values());

    const waitingCount = isOut ? checkedInBookings.length : waitingBookings.length;
    const processedToday = isOut ? Number(g.gateOutToday || 0) : Number(g.gateInToday || 0);
    const blockedToday = Number(g.blockedToday || 0);
    const totalVehiclesAtLane = waitingCount + Number(g.pendingToday || 0);

    cameras.push({
      id: camId,
      name: `${g.name} (${g.code})`,
      location: g.location || 'Cảng Tiên Sa – Đà Nẵng',
      zone: 'GATE',
      type: 'GATE',
      lane,
      status: g.isActive ? 'ONLINE' : 'OFFLINE',
      vehicles: totalVehiclesAtLane,
      trafficStatus: g.isActive ? classifyTraffic(totalVehiclesAtLane) : null,
      alertType: !g.isActive ? 'OFFLINE' : blockedToday > 0 ? 'GATE_BLOCKED' : totalVehiclesAtLane >= 9 ? 'CONGESTION' : null,
      gateWaiting: waitingCount,
      gateProcessing: isOut ? Number(g.pendingToday || 0) : checkedInBookings.length,
      gateApproved: processedToday,
      gateRejected: blockedToday,
      lastPlate: latestTx?.plate || null,
      lastContainer: latestTx?.container || null,
      lastActivityAt: latestTx?.checkedAt || g.lastActivityAt || null,
      lastUpdateMin: minutesAgo(latestTx?.checkedAt || g.lastActivityAt),
      detectedVehicles,
    });
  });

  // 2. Camera Bãi Container (từ yard_blocks & yard_slots thật: Khu A, B, C, D)
  const ZONE_META = {
    A: { name: 'Khu Bãi A (Block A01–A04)', location: 'Bãi Hàng Xuất / Khô – Khu A' },
    B: { name: 'Khu Bãi B (Block B01–B04)', location: 'Bãi Container – Khu B' },
    C: { name: 'Khu Bãi C (Block C01–C10)', location: 'Bãi Hàng Nhập / DG – Khu C' },
    D: { name: 'Khu Bãi D (Block D01–D02)', location: 'Bãi Container Lạnh – Khu D' },
  };

  for (const z of yardZones) {
    const key = String(z.zoneKey || '').toUpperCase();
    const meta = ZONE_META[key] || { name: `Khu Bãi ${key}`, location: `Bãi Container – Khu ${key}` };
    const camId = `CAM-YARD-${key}`;
    const tasksInZone = activeYardTasks.filter((t) => String(t.block || '').toUpperCase().startsWith(key));
    const eqInZone = equipments.filter((e) => String(e.block || '').toUpperCase().startsWith(key));
    const occupancyPct = z.totalSlots > 0 ? Math.round((Number(z.occupiedSlots) / Number(z.totalSlots)) * 100) : 0;
    const zoneIncidents = openIncidents.filter((inc) =>
      String(inc.location || '').toUpperCase().includes(`BLOCK ${key}`) ||
      String(inc.location || '').toUpperCase().includes(`KHU ${key}`) ||
      new RegExp(`\\b${key}0\\d\\b`, 'i').test(String(inc.location || ''))
    );
    const highBlock = highDensityBlocks.find((b) => b.zoneKey === key);

    const detectedVehicles = tasksInZone.slice(0, 8).map((t) => ({
      id: t.code || `TASK-${String(t.id).slice(0, 6)}`,
      plate: t.plate || t.equipment || 'Xe nội bãi',
      driver: t.driver || 'Vận hành bãi',
      status: t.status || 'IN_PROGRESS',
      task: `${t.type || 'Tác nghiệp'} (${t.block || `Khu ${key}`})`,
      container: t.container || '—',
      gateBooking: null,
      bookingStatus: null,
    }));

    const hasAlert = zoneIncidents.length > 0 || Boolean(highBlock);
    cameras.push({
      id: camId,
      name: meta.name,
      location: meta.location,
      zone: 'YARD',
      type: 'YARD',
      status: 'ONLINE',
      vehicles: tasksInZone.length + eqInZone.filter((e) => String(e.status || '').toLowerCase() === 'working').length,
      trafficStatus: classifyTraffic(tasksInZone.length),
      alertType: zoneIncidents.length > 0 ? 'YARD_INCIDENT' : highBlock ? 'HIGH_OCCUPANCY' : null,
      containers: Number(z.occupiedSlots || 0),
      reservedSlots: Number(z.reservedSlots || 0),
      totalSlots: Number(z.totalSlots || 0),
      occupancyPct,
      equipmentCount: eqInZone.length,
      yardActivity: hasAlert ? 'ALERT' : 'NORMAL',
      lastActivityAt: tasksInZone[0]?.updatedAt || new Date().toISOString(),
      lastUpdateMin: tasksInZone[0]?.updatedAt ? minutesAgo(tasksInZone[0].updatedAt) : 0,
      detectedVehicles,
    });
  }

  // 3. Camera Khu Xếp Dỡ / Cầu Tàu (từ thiết bị STS/RTG/RS thật)
  const workingEq = equipments.filter((e) => ['working', 'available'].includes(String(e.status || '').toLowerCase()));
  const loadingTasks = activeYardTasks.filter((t) => /load|discharge|vessel|berth/i.test(String(t.type || '')));
  cameras.push({
    id: 'CAM-BERTH-01',
    name: 'Khu Xếp Dỡ Cầu Tàu 4–5',
    location: 'Cầu tàu Cảng Tiên Sa (Thiết bị nâng hạ)',
    zone: 'LOADING',
    type: 'LOADING',
    status: equipments.length > 0 ? 'ONLINE' : 'WARNING',
    vehicles: loadingTasks.length + workingEq.filter((e) => String(e.status || '').toLowerCase() === 'working').length,
    trafficStatus: classifyTraffic(loadingTasks.length),
    alertType: null,
    equipmentCount: equipments.length,
    activeEquipmentCount: workingEq.length,
    lastActivityAt: loadingTasks[0]?.updatedAt || new Date().toISOString(),
    lastUpdateMin: loadingTasks[0]?.updatedAt ? minutesAgo(loadingTasks[0].updatedAt) : 0,
    detectedVehicles: equipments.slice(0, 6).map((e) => ({
      id: e.code,
      plate: e.code,
      driver: e.operator || 'Chưa phân công',
      status: e.status || 'Available',
      task: `${e.name || e.type}${e.block ? ` · Block ${e.block}` : ''}`,
      container: '—',
      gateBooking: null,
      bookingStatus: null,
    })),
  });

  // 4. Cảnh báo thật 100% từ DB
  for (const inc of openIncidents) {
    const locUpper = String(inc.location || '').toUpperCase();
    let camId = 'CAM-GATE-01';
    if (locUpper.includes('CỔNG RA') || locUpper.includes('GATE-02')) camId = 'CAM-GATE-02';
    else if (/\bA0\d\b|KHU A/.test(locUpper)) camId = 'CAM-YARD-A';
    else if (/\bB0\d\b|KHU B/.test(locUpper)) camId = 'CAM-YARD-B';
    else if (/\bC\d\d\b|KHU C/.test(locUpper)) camId = 'CAM-YARD-C';
    else if (/\bD0\d\b|KHU D/.test(locUpper)) camId = 'CAM-YARD-D';

    alerts.push({
      id: inc.code || inc.id,
      type: 'INCIDENT',
      severity: ['CRITICAL', 'HIGH'].includes(inc.severity) ? 'HIGH' : inc.severity === 'LOW' ? 'LOW' : 'MEDIUM',
      camId,
      location: inc.location || 'Khu vực cảng',
      message: `${inc.type}${inc.container ? ` (${inc.container})` : ''}: ${String(inc.description || '').slice(0, 120)}`,
      age: minutesAgo(inc.reportedAt) ?? 0,
      reportedAt: inc.reportedAt,
    });
  }

  for (const fail of gateFailuresToday.slice(0, 4)) {
    const isOut = String(fail.gateCode || '').toUpperCase().includes('02');
    alerts.push({
      id: `GATE-FAIL-${String(fail.id).slice(0, 6).toUpperCase()}`,
      type: 'GATE_BLOCKED',
      severity: 'MEDIUM',
      camId: isOut ? 'CAM-GATE-02' : 'CAM-GATE-01',
      location: fail.gateCode || 'Cổng kiểm soát',
      message: `Xe ${fail.plate || '(không rõ)'} bị chặn: ${fail.reason || fail.status}`,
      age: minutesAgo(fail.verifiedAt) ?? 0,
      reportedAt: fail.verifiedAt,
    });
  }

  for (const b of highDensityBlocks) {
    const pct = Math.round((Number(b.occupied) / Number(b.total)) * 100);
    alerts.push({
      id: `DENSITY-${b.block}`,
      type: 'HIGH_OCCUPANCY',
      severity: pct >= 90 ? 'HIGH' : 'MEDIUM',
      camId: `CAM-YARD-${b.zoneKey}`,
      location: `Block ${b.block}`,
      message: `Mật độ bãi cao (${b.occupied}/${b.total} ô — ${pct}%). Cần cân nhắc điều phối sang block lân cận.`,
      age: 0,
      reportedAt: new Date().toISOString(),
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    cameras,
    alerts,
    incidents: recentIncidents.map((r) => ({
      id: r.code || r.id,
      rawId: r.id,
      type: r.type,
      severity: r.severity,
      location: r.location,
      containerNo: r.container || null,
      description: r.description,
      status: r.status,
      reportedBy: r.reportedBy || 'Điều độ viên',
      reportedAt: r.reportedAt,
    })),
    summary: {
      totalContainersInYard: yardZones.reduce((s, z) => s + Number(z.occupiedSlots || 0), 0),
      vehiclesInPort: checkedInBookings.length,
      waitingAtGate: waitingBookings.length,
    },
  };
}

module.exports = { getOverview, getCameraMonitoring };
