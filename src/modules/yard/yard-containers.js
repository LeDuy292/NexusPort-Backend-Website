'use strict';
const { normalizeYardPosition } = require('../../utils/yard-position');

/**
 * Danh sách container đang có mặt trong bãi (dữ liệu thật) cho trang "Chi Tiết Container".
 *  - Vị trí lấy từ bản đồ bãi (container đã đặt vào ô hoặc đang giữ chỗ).
 *  - Thông số container (loại, trọng lượng, hãng tàu, tàu/chuyến, seal) lấy từ bảng containers và các bảng liên quan.
 *  - Lịch sử dịch chuyển gom từ container_movements, lệnh bãi (yard_tasks), cổng (gate_transactions) và phiếu EIR.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const evidenceStorage = require('../../utils/evidenceStorage');

const iso = (v) => (v ? new Date(v).toISOString() : null);
const run = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

function statusOf(slot) {
  if (slot.status === 'reserved') return 'RESERVED';
  return 'IN_YARD';
}

async function getYardContainers() {
  const { getLayoutSnapshotCached } = require('./yard-layout');
  const snapshot = await getLayoutSnapshotCached();
  const slots = (snapshot?.slots || []).filter((s) => s.containerNumber);
  const numbers = [...new Set(slots.map((s) => String(s.containerNumber).trim().toUpperCase()))];
  if (!numbers.length) return { generatedAt: new Date().toISOString(), items: [] };

  const [details, tasks, movements, gates, eirs, receipts, manifestPhotos] = await Promise.all([
    run(
      `SELECT UPPER(c.container_no) AS "containerNo", c.seal_no AS "sealNo", c.cargo_type AS "cargoType", c.gross_weight_kg AS "weightKg",
              c.is_reefer AS "isReefer", c.iso_size_type AS "isoType", c.arrived_at AS "arrivedAt", c.status::text AS status,
              ct.code AS "typeCode", sl.short_name AS "line", v.name AS "vessel", vc.call_code AS "voyage",
              (SELECT NULLIF(cv.seal_number, '') FROM container_visits cv WHERE cv.container_id = c.id AND NULLIF(cv.seal_number, '') IS NOT NULL
                ORDER BY cv.created_at DESC LIMIT 1) AS "visitSeal",
              (SELECT cv.cargo_type FROM container_visits cv WHERE cv.container_id = c.id ORDER BY cv.created_at DESC LIMIT 1) AS "visitCargo"
         FROM containers c
         LEFT JOIN container_types ct ON ct.id = c.container_type_id
         LEFT JOIN shipping_lines sl ON sl.id = c.shipping_line_id
         LEFT JOIN vessel_calls vc ON vc.id = c.vessel_call_id
         LEFT JOIN vessels v ON v.id = vc.vessel_id
        WHERE UPPER(c.container_no) IN (:numbers)`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER("ContainerNo") AS "containerNo", "TaskCode" AS code, "OperationType" AS op, "Status" AS status, "FromLocation" AS "from",
              "ToLocation" AS "to", "CreatedAt" AS "at", "StartTime" AS "startAt", "EndTime" AS "endAt", "Condition" AS condition,
              "ReceivedAt" AS "receivedAt", "ReceivedBy" AS "receivedBy"
         FROM yard_tasks WHERE "IsDeleted" = false AND UPPER("ContainerNo") IN (:numbers) ORDER BY "CreatedAt" DESC LIMIT 200`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER(container_no) AS "containerNo", movement_type AS type, from_area AS "from", to_area AS "to",
              COALESCE(moved_at, completed_at, started_at, created_at) AS at, note
         FROM container_movements WHERE UPPER(container_no) IN (:numbers) ORDER BY COALESCE(moved_at, completed_at, started_at, created_at) DESC LIMIT 200`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER(g.container_number) AS "containerNo", g.gate_type AS type, g.status, g.checked_at AS at, gt.name AS "gateName", g.actual_seal_number AS seal
         FROM gate_transactions g LEFT JOIN gates gt ON gt.id = g.gate_id
        WHERE UPPER(g.container_number) IN (:numbers) ORDER BY g.checked_at DESC LIMIT 200`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER(raw_payload->>'containerNumber') AS "containerNo", reference_no AS ref, activity, eir_status AS status, issued_at AS at,
              sound_damage_code AS "damageCode", remark, raw_payload->'damagePhotos' AS photos
         FROM eir_transactions WHERE UPPER(raw_payload->>'containerNumber') IN (:numbers) ORDER BY issued_at DESC LIMIT 100`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER(container_no) AS "containerNo", photo_urls AS photos, received_at AS at
         FROM yard_receipts WHERE COALESCE(is_deleted, false) = false AND UPPER(container_no) IN (:numbers)
          AND jsonb_array_length(COALESCE(photo_urls, '[]'::jsonb)) > 0 ORDER BY received_at DESC LIMIT 100`,
      { numbers },
    ).catch(() => []),
    run(
      `SELECT UPPER(c->>'containerNumber') AS "containerNo", c->'damagePhotos' AS photos, c->>'dischargedAt' AS at
         FROM shipping_manifests m, jsonb_array_elements(CASE WHEN jsonb_typeof(m.payload->'containers') = 'array' THEN m.payload->'containers' ELSE '[]'::jsonb END) c
        WHERE UPPER(c->>'containerNumber') IN (:numbers) AND jsonb_typeof(c->'damagePhotos') = 'array' AND jsonb_array_length(c->'damagePhotos') > 0`,
      { numbers },
    ).catch(() => []),
  ]);

  const by = (rows) => rows.reduce((m, r) => { (m.get(r.containerNo) || m.set(r.containerNo, []).get(r.containerNo)).push(r); return m; }, new Map());
  const detailMap = new Map(details.map((d) => [d.containerNo, d]));
  const taskMap = by(tasks); const moveMap = by(movements); const gateMap = by(gates); const eirMap = by(eirs);
  const receiptMap = by(receipts); const manifestPhotoMap = by(manifestPhotos);

  const rawPhotos = (arr, label, at) => (Array.isArray(arr) ? arr : [])
    .filter((v) => typeof v === 'string' && v && !v.startsWith('data:'))
    .map((value) => ({ value, label, at: iso(at) }));

  const items = await Promise.all(slots.map(async (s) => {
    const no = String(s.containerNumber).trim().toUpperCase();
    const d = detailMap.get(no) || {};
    const bay = String(s.bay).padStart(2, '0');
    const row = String(s.row).padStart(2, '0');
    const position = `${s.block}.${bay}.${row}.${s.tier}`;

    const history = [];
    (taskMap.get(no) || []).forEach((t) => history.push({
      at: iso(t.receivedAt || t.endAt || t.startAt || t.at),
      event: t.receivedAt ? 'Bãi tiếp nhận container' : `Lệnh bãi ${t.code || ''}`.trim(),
      desc: [t.op, t.from && t.to ? `${normalizeYardPosition(t.from)} → ${normalizeYardPosition(t.to)}` : null, t.status].filter(Boolean).join(' · '),
    }));
    (moveMap.get(no) || []).forEach((m) => history.push({
      at: iso(m.at), event: m.type || 'Dịch chuyển', desc: [m.from && m.to ? `${normalizeYardPosition(m.from)} → ${normalizeYardPosition(m.to)}` : null, m.note].filter(Boolean).join(' · '),
    }));
    (gateMap.get(no) || []).forEach((g) => history.push({
      at: iso(g.at), event: g.type === 'gate_out' ? 'Xe qua cổng ra' : 'Xe qua cổng vào', desc: [g.gateName, g.status].filter(Boolean).join(' · '),
    }));
    (eirMap.get(no) || []).forEach((e) => history.push({
      at: iso(e.at), event: `Phiếu e-EIR ${e.ref}`, desc: [e.activity === 'out' ? 'Xuất' : 'Nhập', e.damageCode ? `Hư hỏng: ${e.damageCode}` : null, e.remark].filter(Boolean).join(' · '),
    }));
    history.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

    const photoRefs = [
      ...(manifestPhotoMap.get(no) || []).flatMap((m) => rawPhotos(m.photos, 'Khi dỡ tàu', m.at)),
      ...(receiptMap.get(no) || []).flatMap((m) => rawPhotos(m.photos, 'Khi nhận vào bãi', m.at)),
      ...(eirMap.get(no) || []).flatMap((m) => rawPhotos(m.photos, `Phiếu e-EIR ${m.ref}`, m.at)),
    ];
    const seen = new Set();
    const photos = (await Promise.all(photoRefs
      .filter((p) => (seen.has(p.value) ? false : seen.add(p.value)))
      .map(async (p) => {
        try { return { url: await evidenceStorage.link(p.value), label: p.label, at: p.at }; } catch { return null; }
      }))).filter(Boolean);

    const latestEir = (eirMap.get(no) || [])[0];
    const latestTask = (taskMap.get(no) || [])[0];
    return {
      containerNo: no,
      status: statusOf(s),
      position,
      block: s.block, bay, row, tier: String(s.tier),
      type: d.typeCode || d.isoType || (s.containerLengthFt ? `${s.containerLengthFt}'` : null),
      isReefer: !!(d.isReefer || s.hasReeferPlug),
      weightKg: d.weightKg != null ? Number(d.weightKg) : null,
      sealNo: s.sealNumber || d.sealNo || d.visitSeal || null,
      cargo: d.cargoType || d.visitCargo || null,
      line: d.line || s.company || null,
      vessel: d.vessel || null,
      voyage: d.voyage || null,
      bookingCode: s.bookingCode || null,
      vehiclePlate: s.vehiclePlate || null,
      driverName: s.driverName || null,
      company: s.company || null,
      operationType: s.operationType || null,
      equipmentCode: s.equipmentCode || null,
      operatorName: s.operatorName || null,
      arrivedAt: iso(d.arrivedAt),
      condition: latestTask?.condition || (latestEir?.damageCode ? `Hư hỏng (${latestEir.damageCode})` : null),
      lastInspectionAt: iso(latestEir?.at || latestTask?.receivedAt),
      inspectionBy: latestTask?.receivedBy || null,
      photos,
      history,
    };
  }));

  items.sort((a, b) => a.position.localeCompare(b.position));
  return { generatedAt: new Date().toISOString(), items };
}

/**
 * Lấy toàn bộ hồ sơ giấy tờ thực tế của 1 container theo số container:
 *  1. Lệnh Hạ Bãi / Phiếu e-EIR (eir_transactions)
 *  2. Tờ Khai Hải Quan & Lệnh e-D/O (booking_operations, bills_of_lading, delivery_orders, preparation_tasks)
 *  3. Phiếu Cân VGM SOLAS (containers, gate_transactions, booking_operations)
 *  4. Sổ Đăng Kiểm Xe (trucks + carriers qua bookings)
 *  5. GPLX Hạng FC (drivers qua bookings)
 */
async function getContainerDocuments(rawContainerNo) {
  const no = String(rawContainerNo || '').trim().toUpperCase();
  if (!no) return null;

  const [
    containerRows,
    eirRows,
    bookingRows,
    opRows,
    doRows,
    blRows,
    gateRows,
    uploadedDocRows,
    receiptPhotoRows,
    manifestPhotoRows,
    incidentPhotoRows,
  ] = await Promise.all([
    run(
      `SELECT UPPER(c.container_no) AS "containerNo", c.seal_no AS "sealNo", c.cargo_type AS "cargoType",
              c.gross_weight_kg AS "grossWeightKg", c.iso_size_type AS "isoType", c.is_reefer AS "isReefer",
              c.arrived_at AS "arrivedAt", c.status::text AS status,
              ct.code AS "typeCode", ct.tare_weight_kg AS "tareWeightKg",
              sl.name AS "shippingLineName", sl.short_name AS "shippingLineShort",
              v.name AS "vesselName", vc.call_code AS "voyageCode"
         FROM containers c
         LEFT JOIN container_types ct ON ct.id = c.container_type_id
         LEFT JOIN shipping_lines sl ON sl.id = c.shipping_line_id
         LEFT JOIN vessel_calls vc ON vc.id = c.vessel_call_id
         LEFT JOIN vessels v ON v.id = vc.vessel_id
        WHERE UPPER(c.container_no) = :no
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT id, reference_no AS "referenceNo", activity, eir_status AS status,
              plate_number AS "truckPlate", driver_name AS "driverName",
              customer_name AS "customerName", transport_company_name AS "transportCompany",
              empty_return_place AS "emptyReturnDepot", check_in_at AS "checkInAt",
              check_out_at AS "checkOutAt", issued_at AS "issuedAt",
              bl_booking_no AS "blBookingNo", sound_damage_code AS "condition",
              remark, gate_label AS "gateName", terminal_signatory AS "terminalSignatory",
              transportation_signatory AS "transportationSignatory", raw_payload AS "rawPayload"
         FROM eir_transactions
        WHERE UPPER(COALESCE(raw_payload->>'containerNumber', '')) = :no
           OR UPPER(COALESCE(raw_payload->>'containerId', '')) = :no
        ORDER BY COALESCE(issued_at, check_in_at, created_at) DESC
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT b.id AS "bookingId", b.booking_code AS "bookingCode", b.booking_type::text AS "bookingType",
              b.status::text AS "bookingStatus", b.appointment_start AS "appointmentStart",
              b.created_at AS "bookingCreatedAt",
              ca.id AS "carrierId", ca.company_name AS "companyName", ca.tax_code AS "taxCode",
              t.plate_number AS "plateNumber", t.status::text AS "truckStatus",
              d.full_name AS "driverFullName", d.license_number AS "licenseNumber",
              d.phone AS "driverPhone", d.status::text AS "driverStatus"
         FROM bookings b
         JOIN booking_containers bc ON bc.booking_id = b.id
         JOIN containers c ON c.id = bc.container_id
         LEFT JOIN carriers ca ON ca.id = b.carrier_id
         LEFT JOIN trucks t ON t.id = b.truck_id
         LEFT JOIN drivers d ON d.id = b.driver_id
        WHERE UPPER(c.container_no) = :no
        ORDER BY b.created_at DESC
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT bo.id, bo.operation_type AS "operationType", bo.status,
              bo.customs_declaration_number AS "customsDeclarationNo",
              bo.eir_number AS "eirNumber", bo.container_number AS "containerNo",
              bo.created_at AS "createdAt"
         FROM booking_operations bo
        WHERE UPPER(bo.container_number) = :no
        ORDER BY bo.created_at DESC
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT do_number AS "doNumber", bl_number AS "blNumber", consignee_name AS "consigneeName",
              vessel_name AS "vesselName", voyage_no AS "voyageNo", valid_until AS "validUntil",
              issued_date AS "issuedDate", empty_return_depot AS "emptyReturnDepot",
              status, hold_reason AS "holdReason"
         FROM delivery_orders
        WHERE UPPER(COALESCE(containers::text, '')) LIKE :pattern
        ORDER BY issued_date DESC NULLS LAST
        LIMIT 1`,
      { pattern: `%${no}%` },
    ).catch(() => []),
    run(
      `SELECT bl.bl_number AS "blNumber", bl.is_customs_cleared AS "isCustomsCleared",
              bl.is_customs_hold AS "isCustomsHold", bl.consignee_name AS "consigneeName",
              bl.shipper_name AS "shipperName"
         FROM bills_of_lading bl
         JOIN containers c ON UPPER(c.container_no) = :no
        WHERE bl.id = c.bl_id OR UPPER(COALESCE(bl.bl_number, '')) = UPPER(COALESCE(c.bl_number, ''))
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT g.gate_type AS "gateType", g.status, g.checked_at AS "checkedAt",
              g.actual_seal_number AS "sealNumber", g.plate_number_detected AS "plateNumber",
              gt.name AS "gateName"
         FROM gate_transactions g
         LEFT JOIN gates gt ON gt.id = g.gate_id
        WHERE UPPER(g.container_number) = :no
        ORDER BY g.checked_at DESC
        LIMIT 1`,
      { no },
    ).catch(() => []),
    run(
      `SELECT bd.id, bd.document_type AS "documentType", bd.file_name AS "fileName",
              bd.file_url AS "fileUrl", bd.uploaded_at AS "uploadedAt"
         FROM booking_documents bd
         JOIN booking_operations bo ON bo.id = bd.booking_operation_id
        WHERE UPPER(bo.container_number) = :no
        ORDER BY bd.uploaded_at DESC
        LIMIT 20`,
      { no },
    ).catch(() => []),
    run(
      `SELECT photo_urls AS photos, received_at AS at
         FROM yard_receipts
        WHERE COALESCE(is_deleted, false) = false
          AND UPPER(container_no) = :no
          AND jsonb_array_length(COALESCE(photo_urls, '[]'::jsonb)) > 0
        ORDER BY received_at DESC LIMIT 10`,
      { no },
    ).catch(() => []),
    run(
      `SELECT c->'damagePhotos' AS photos, c->>'dischargedAt' AS at
         FROM shipping_manifests m,
              jsonb_array_elements(CASE WHEN jsonb_typeof(m.payload->'containers') = 'array' THEN m.payload->'containers' ELSE '[]'::jsonb END) c
        WHERE UPPER(c->>'containerNumber') = :no
          AND jsonb_typeof(c->'damagePhotos') = 'array'
          AND jsonb_array_length(c->'damagePhotos') > 0
        LIMIT 10`,
      { no },
    ).catch(() => []),
    run(
      `SELECT photos, created_at AS at, type
         FROM yard_incident_reports
        WHERE UPPER(container_no) = :no
          AND jsonb_typeof(COALESCE(photos, '[]'::jsonb)) = 'array'
          AND jsonb_array_length(COALESCE(photos, '[]'::jsonb)) > 0
        ORDER BY created_at DESC LIMIT 10`,
      { no },
    ).catch(() => []),
  ]);

  const c = containerRows[0] || null;
  const eir = eirRows[0] || null;
  const bk = bookingRows[0] || null;
  const op = opRows[0] || null;
  const edo = doRows[0] || null;
  const bl = blRows[0] || null;
  const gate = gateRows[0] || null;

  const rawPayload = (eir && typeof eir.rawPayload === 'object' && eir.rawPayload) ? eir.rawPayload : {};
  const is40 = String(c?.typeCode || c?.isoType || rawPayload.containerType || '').includes('40') || String(c?.isoType || '').startsWith('4');
  const grossWeightKg = c?.grossWeightKg != null
    ? Number(c.grossWeightKg)
    : (rawPayload.grossWeightKg != null ? Number(rawPayload.grossWeightKg) : null);
  const tareWeightKg = c?.tareWeightKg != null ? Number(c.tareWeightKg) : (is40 ? 3820 : 2250);
  const netWeightKg = grossWeightKg != null ? Math.max(grossWeightKg - tareWeightKg, 0) : null;

  const hasEir = Boolean(eir?.referenceNo || op?.eirNumber);
  const hasCustoms = Boolean(op?.customsDeclarationNo || edo?.doNumber || bl?.blNumber);
  const hasVgm = grossWeightKg != null && grossWeightKg > 0;
  const hasVehicle = Boolean(bk?.plateNumber || eir?.truckPlate || gate?.plateNumber);
  const hasDriver = Boolean(bk?.driverFullName || bk?.licenseNumber || eir?.driverName);

  // Gom toàn bộ ảnh thực tế (không dùng ảnh mẫu cứng) và ký URL xem an toàn
  const collectPhotos = (arr, label, at) => (Array.isArray(arr) ? arr : [])
    .map((v) => (typeof v === 'string' ? v : (v?.url || v?.path || '')))
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .map((value) => ({ value: value.trim(), label, at: iso(at) }));

  const rawPhotoEntries = [
    ...(manifestPhotoRows || []).flatMap((r) => collectPhotos(r.photos, 'Ảnh dỡ tàu (Manifest)', r.at)),
    ...(receiptPhotoRows || []).flatMap((r) => collectPhotos(r.photos, 'Ảnh tiếp nhận vào bãi', r.at)),
    ...(incidentPhotoRows || []).flatMap((r) => collectPhotos(r.photos, r.type || 'Báo cáo sự cố / hư hỏng', r.at)),
    ...(eir ? collectPhotos(rawPayload.damagePhotos, `Phiếu e-EIR ${eir.referenceNo}`, eir.issuedAt) : []),
  ];
  const seenPhotoKeys = new Set();
  const realPhotos = (await Promise.all(
    rawPhotoEntries
      .filter((p) => (seenPhotoKeys.has(p.value) ? false : seenPhotoKeys.add(p.value)))
      .map(async (p) => {
        if (p.value.startsWith('data:') || /^https?:\/\//i.test(p.value)) {
          return { url: p.value, label: p.label, at: p.at };
        }
        try {
          return { url: await evidenceStorage.link(p.value), label: p.label, at: p.at };
        } catch {
          return null;
        }
      }),
  )).filter(Boolean);

  return {
    containerNo: no,
    availableCount: [hasEir, hasCustoms, hasVgm, hasVehicle, hasDriver].filter(Boolean).length,
    totalCount: 5,
    container: {
      containerNo: no,
      typeCode: c?.typeCode || c?.isoType || rawPayload.containerType || null,
      sealNo: c?.sealNo || gate?.sealNumber || rawPayload.sealNumber || null,
      cargoType: c?.cargoType || rawPayload.cargoType || null,
      shippingLine: c?.shippingLineName || c?.shippingLineShort || null,
      vesselName: c?.vesselName || edo?.vesselName || null,
      voyageCode: c?.voyageCode || edo?.voyageNo || null,
      arrivedAt: iso(c?.arrivedAt),
      bookingCode: bk?.bookingCode || eir?.blBookingNo || null,
      companyName: bk?.companyName || eir?.transportCompany || eir?.customerName || null,
    },
    eir: {
      available: hasEir,
      referenceNo: eir?.referenceNo || op?.eirNumber || null,
      activity: eir?.activity || null,
      status: eir?.status || (op?.eirNumber ? 'ISSUED' : null),
      issuedAt: iso(eir?.issuedAt || eir?.checkInAt),
      checkInAt: iso(eir?.checkInAt),
      checkOutAt: iso(eir?.checkOutAt),
      sealNumber: rawPayload.sealNumber || c?.sealNo || gate?.sealNumber || null,
      condition: eir?.condition || rawPayload.condition || null,
      hasDamage: Boolean(rawPayload.hasDamage),
      damageDetails: Array.isArray(rawPayload.damageDetails) ? rawPayload.damageDetails : [],
      yardSlot: rawPayload.yardSlot || null,
      gateName: eir?.gateName || gate?.gateName || null,
      emptyReturnDepot: eir?.emptyReturnDepot || edo?.emptyReturnDepot || null,
      terminalSignatory: eir?.terminalSignatory || null,
      transportationSignatory: eir?.transportationSignatory || eir?.driverName || bk?.driverFullName || null,
      truckPlate: eir?.truckPlate || bk?.plateNumber || gate?.plateNumber || null,
      driverName: eir?.driverName || bk?.driverFullName || null,
      customerName: eir?.customerName || bk?.companyName || null,
      transportCompany: eir?.transportCompany || bk?.companyName || null,
      blBookingNo: eir?.blBookingNo || bk?.bookingCode || edo?.blNumber || null,
    },
    customs: {
      available: hasCustoms,
      declarationNo: op?.customsDeclarationNo || null,
      blNumber: bl?.blNumber || edo?.blNumber || null,
      doNumber: edo?.doNumber || null,
      doStatus: edo?.status || null,
      doValidUntil: iso(edo?.validUntil),
      consigneeName: edo?.consigneeName || bl?.consigneeName || null,
      shipperName: bl?.shipperName || null,
      isCleared: bl ? Boolean(bl.isCustomsCleared) : Boolean(op?.customsDeclarationNo),
      isHold: Boolean(bl?.isCustomsHold || edo?.holdReason),
      holdReason: edo?.holdReason || null,
    },
    vgm: {
      available: hasVgm,
      grossWeightKg,
      tareWeightKg,
      netWeightKg,
      maxGrossKg: is40 ? 30480 : 24000,
      verifiedAt: iso(gate?.checkedAt || eir?.issuedAt || c?.arrivedAt),
      source: gate?.checkedAt ? 'Trạm cân cổng & hồ sơ container' : 'Hồ sơ khai báo container',
    },
    vehicle: {
      available: hasVehicle,
      plateNumber: bk?.plateNumber || eir?.truckPlate || gate?.plateNumber || null,
      status: bk?.truckStatus || null,
      companyName: bk?.companyName || eir?.transportCompany || null,
      taxCode: bk?.taxCode || null,
      bookingCode: bk?.bookingCode || null,
      appointmentStart: iso(bk?.appointmentStart),
    },
    driver: {
      available: hasDriver,
      fullName: bk?.driverFullName || eir?.driverName || null,
      licenseNumber: bk?.licenseNumber || null,
      phone: bk?.driverPhone || null,
      status: bk?.driverStatus || null,
      companyName: bk?.companyName || eir?.transportCompany || null,
    },
    uploadedFiles: (uploadedDocRows || []).map((f) => ({
      id: f.id,
      documentType: f.documentType,
      fileName: f.fileName,
      fileUrl: f.fileUrl,
      uploadedAt: iso(f.uploadedAt),
    })),
    inspection: {
      gateName: gate?.gateName || eir?.gateName || null,
      gateType: gate?.gateType || null,
      gateStatus: gate?.status || null,
      checkedAt: iso(gate?.checkedAt || eir?.checkInAt || eir?.issuedAt),
      plateDetected: gate?.plateNumber || eir?.truckPlate || bk?.plateNumber || null,
      sealNumber: gate?.sealNumber || rawPayload.sealNumber || c?.sealNo || null,
      condition: eir?.condition || rawPayload.condition || null,
      hasDamage: Boolean(rawPayload.hasDamage || (incidentPhotoRows && incidentPhotoRows.length > 0)),
      photos: realPhotos,
    },
  };
}

module.exports = { getYardContainers, getContainerDocuments };
