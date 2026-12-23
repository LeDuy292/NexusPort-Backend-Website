'use strict';
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { BOOKING_FIELDS } = require('../driver-bookings/driver-bookings.service');
const { POLICY, fail, activeBooking, decorate, checkArrival, checkCall, expectedVersion } = require('./dispatch.policy');
const { getNewManifestAppointment } = require('./manifest-appointment');
const admission = require('./yard-admission');
const { normalizeYardPosition } = require('../../utils/yard-position');
const { matchRegistration } = require('./manifest-booking-source');
const { synchronizedBookingStatus } = require('./booking-approval');
const query = (sql, replacements = {}, transaction) => sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT });

const DEFAULT_CARRIER_ID = 'c1010101-0000-0000-0000-000000000001';
const normalizePlate = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function syncSingleManifestBooking(gb, context) {
  if (gb.syncDisabled) return;
  const { carriers, drivers, trucks, containerTypes, containerTypeIds } = context;
  const bookingCode = String(gb.id || gb.bookingCode || '').trim();
  if (!bookingCode) return;

  const gbStatus = String(gb.status || '').toLowerCase();
  const plateRaw = String(gb.licensePlate || gb.vehiclePlate || gb.suggestedPlate || gb.vehicleSnapshot?.plateNumber || '').trim();
  const driverRaw = String(gb.driverName || gb.suggestedDriver || gb.driverSnapshot?.fullName || '').trim();
  const hasTransportAssignment = Boolean(gb.transportSubmitted || gb.eportOrderId || (plateRaw && driverRaw));

  if ((gbStatus === 'waitingtransport' && !hasTransportAssignment) || ['rejected', 'canceled', 'cancelled'].includes(gbStatus) || !plateRaw) {
    await sequelize.query(
      `UPDATE bookings SET status = 'canceled', updated_at = now()
       WHERE booking_code = :bookingCode AND status::text IN ('pending','approved','ready')`,
      { replacements: { bookingCode }, type: QueryTypes.UPDATE, logging: false }
    );
    return;
  }

  const isEligible = ['ready', 'approved', 'pending', 'under review'].includes(gbStatus) ||
    hasTransportAssignment ||
    gb.portBillPaid === true ||
    String(gb.paymentStatus || '').toLowerCase() === 'paid';
  if (!isEligible || !driverRaw) return;

  let createdDriver;
  let createdTruck;
  await sequelize.transaction({ logging: false }, async transaction => {
    const tQuery = (sql, replacements = {}) => query(sql, replacements, transaction);

    let [existing] = await tQuery(
      `SELECT id, carrier_id, driver_id, truck_id, vehicle_plate, driver_name, booking_type::text AS booking_type,
              status::text AS status, appointment_start, description, gate_type
       FROM bookings WHERE booking_code = :bookingCode LIMIT 1 FOR UPDATE`,
      { bookingCode }
    );
    if (!existing && gb.direction === 'EXPORT' && gb.eportOrderId && gb.exportBookingId) {
      [existing] = await tQuery(`SELECT b.id,b.carrier_id,b.driver_id,b.truck_id,b.vehicle_plate,b.driver_name,
          b.booking_type::text AS booking_type,b.status::text AS status,b.appointment_start,b.description,b.gate_type
        FROM export_transport_links a JOIN bookings b ON b.id=a.gate_booking_id
        JOIN export_booking_containers e ON e.id=a.export_container_id
        JOIN eport_service_registrations r ON r.id=a.registration_id
        WHERE (r.id=:registrationId OR r.draft_id=:registrationId) AND e.export_booking_id=:exportBookingId
          AND upper(trim(e.container_no))=:containerNo AND b.status::text NOT IN ('canceled','rejected','expired')
        FOR UPDATE OF b`, {registrationId:gb.eportOrderId,exportBookingId:gb.exportBookingId,
        containerNo:String(gb.containerId||gb.containerNumber||'').trim().toUpperCase()});
    }
    // Lịch đã thực hiện hoặc đã đóng là lịch sử: không đồng bộ đè (tránh mở lại lượt lấy/hạ hàng đã xong hoặc đã hủy).
    const closedExisting = existing && ['checked_in','completed','canceled','rejected','expired'].includes(String(existing.status || '').toLowerCase());
    const linkExport = async bookingId => {
      if (gb.direction !== 'EXPORT' || !gb.eportOrderId || !gb.exportBookingId) return;
      const [linked] = await tQuery(`SELECT a.export_container_id FROM export_transport_links a
        JOIN eport_service_registrations r ON r.id=a.registration_id
        WHERE a.gate_booking_id=:bookingId AND (r.id=:registrationId OR r.draft_id=:registrationId)`,
        {bookingId,registrationId:gb.eportOrderId});
      if (linked) {
        await tQuery('SELECT record_linked_export_receipt(:bookingId)',{bookingId});
        return;
      }
      await tQuery('SELECT bind_export_transport_booking(:bookingId,:registrationId,:containerNo)', {
        bookingId, registrationId: gb.eportOrderId,
        containerNo: String(gb.containerId || gb.containerNumber || '').trim().toUpperCase(),
      });
    };
    if (closedExisting) { await linkExport(existing.id); return; }
    if (existing && ['checked_in', 'completed'].includes(existing.status)) {
      await linkExport(existing.id);
      return;
    }
    // A registered appointment belongs to Booking. Only the explicit rescheduling flow can edit it.
    let newAppointment = existing ? null : await getNewManifestAppointment(gb, tQuery);
    if (!existing && !newAppointment) {
      const fallbackStartStr = gb.vesselEta || (gb.etaDate ? `${gb.etaDate}T08:30:00+07:00` : null);
      const parsedFallback = fallbackStartStr ? Date.parse(String(fallbackStartStr).trim().replace(' ', 'T')) : NaN;
      const fallbackEnd = parsedFallback + 90 * 60000;
      // Replaying a manifest must not create missed trips from stale or missing vessel ETAs.
      if (!Number.isFinite(fallbackEnd) || fallbackEnd <= Date.now()) return;
      newAppointment = { start: new Date(parsedFallback), end: new Date(fallbackEnd) };
    }

    const matchedCarrier = carriers.find(c =>
      c.id === gb.companyId ||
      (gb.company && c.company_name && c.company_name.toLowerCase() === String(gb.company).toLowerCase())
    );
    const fallbackCarrierId = matchedCarrier?.id || carriers[0]?.id || DEFAULT_CARRIER_ID;

    const driverSnapId = gb.driverSnapshot?.id || gb.driverId || null;
    const driverLicense = gb.licenseNumber || gb.driverSnapshot?.licenseNumber || null;
    let driver = drivers.find(d =>
      (driverSnapId && d.id === driverSnapId) ||
      (driverLicense && d.license_number === driverLicense) ||
      (d.full_name && d.full_name.trim().toLowerCase() === driverRaw.toLowerCase())
    );
    if (!driver) {
      const [insertedDriver] = await tQuery(
        `INSERT INTO drivers (carrier_id, full_name, phone, license_number, status)
         VALUES (:carrierId, :fullName, :phone, :licenseNumber, 'active')
         RETURNING id, carrier_id, full_name, license_number, phone`,
        {
          carrierId: fallbackCarrierId,
          fullName: driverRaw,
          phone: gb.phone || gb.driverSnapshot?.phone || '0900000000',
          licenseNumber: driverLicense || `FC-${Date.now().toString().slice(-6)}`,
        }
      );
      driver = insertedDriver;
      createdDriver = driver;
    }

    const truckSnapId = gb.vehicleSnapshot?.id || gb.vehicleId || null;
    const normPlate = normalizePlate(plateRaw);
    let truck = trucks.find(t =>
      (truckSnapId && t.id === truckSnapId) ||
      (normPlate && normalizePlate(t.plate_number) === normPlate)
    );
    if (!truck) {
      const [insertedTruck] = await tQuery(
        `INSERT INTO trucks (carrier_id, plate_number, vehicle_type, status)
         VALUES (:carrierId, :plateNumber, 'ROAD_TRUCK', 'active')
         RETURNING id, carrier_id, plate_number`,
        {
          carrierId: driver.carrier_id || fallbackCarrierId,
          plateNumber: plateRaw,
        }
      );
      truck = insertedTruck;
      createdTruck = truck;
    }

    const carrierId = driver.carrier_id || truck.carrier_id || fallbackCarrierId;
    const containerNo = String(gb.containerId || gb.containerNumber || '').trim().toUpperCase();
    const bookingType = (gb.direction === 'IMPORT' || gb.operation === 'Pickup') ? 'pickup' : 'dropoff';

    let cont = null;
    let reusableVisit = null;
    if (containerNo) {
      const foundConts = await tQuery(
        'SELECT id, container_no, carrier_id FROM containers WHERE UPPER(TRIM(container_no)) = :containerNo LIMIT 1',
        { containerNo }
      );
      cont = foundConts[0] || null;
      if (cont && bookingType === 'pickup') {
        const visits = await tQuery(
          `SELECT v.id, v.visit_status, v.started_at, v.declaration_id,
            (SELECT max(x.appointment_end) FROM booking_containers bc JOIN bookings x ON x.id = bc.booking_id
             WHERE bc.container_visit_id = v.id AND x.booking_type = 'dropoff'
               AND x.status::text NOT IN ('canceled','rejected','expired')) AS inbound_end
           FROM container_visits v
           WHERE v.container_id = :containerId AND v.visit_status IN ('planned','active')
             AND ((NULLIF(v.source_reference,'') IS NOT NULL
                   AND v.source_reference IN (NULLIF(:sourceManifestId,''),NULLIF(:sourceManifestNumber,''))
                   AND (NULLIF(:blNumber,'') IS NULL OR upper(trim(v.bl_booking_no))=upper(trim(:blNumber))))
               OR (NULLIF(v.source_reference,'') IS NULL AND NULLIF(:blNumber,'') IS NOT NULL
                   AND upper(trim(v.bl_booking_no))=upper(trim(:blNumber))))
             AND NOT EXISTS (
               SELECT 1 FROM booking_containers bc JOIN bookings x ON x.id = bc.booking_id
               WHERE bc.container_visit_id = v.id AND x.booking_type = 'pickup'
                 AND (:existingId::uuid IS NULL OR x.id <> :existingId::uuid)
                 AND x.status::text NOT IN ('canceled','rejected','expired')
             )
           ORDER BY v.created_at DESC LIMIT 2`,
          { containerId: cont.id, existingId: existing?.id || null,
            sourceManifestId: gb.sourceManifestId || '', sourceManifestNumber: gb.sourceManifestNumber || '',
            blNumber: gb.blNumber || gb.cargoDeclarationId || '' }
        );
        if (visits.length > 1) throw fail('Có nhiều lượt tiếp nhận cùng nguồn/B/L; cần đối soát trước khi liên kết booking.');
        reusableVisit = visits[0] || null;
      }
    }
    if (bookingType === 'pickup' && !reusableVisit) {
      throw fail('Chưa có lượt tiếp nhận đúng B/L của booking. Không tự dùng lượt lưu bãi khác hoặc tạo giả lượt hạ bãi.');
    }

    const bookingStatus = synchronizedBookingStatus(gb, existing);
    const gateType = bookingType === 'pickup' ? 'GateOut' : 'GateIn';
    const description = normalizeYardPosition(gb.autoYardSlot?.posCode || gb.autoYardSlot?.slotName || gb.yardSlot) || null;

    let bookingId = existing?.id || null;
    if (!existing) {
      const [inserted] = await tQuery(
        `INSERT INTO bookings
          (carrier_id, driver_id, truck_id, vehicle_id, vehicle_plate, driver_name,
           booking_code, booking_type, status, appointment_start, appointment_end,
           gate_type, description, approved_at, valid_from, valid_to, created_at, updated_at)
         VALUES
          (:carrierId, :driverId, :truckId, :truckId, :vehiclePlate, :driverName,
           :bookingCode, :bookingType::booking_type, :status::booking_status, :appointmentStart, :appointmentEnd,
           :gateType, :description, CASE WHEN :status IN ('approved','ready') THEN now() END, :appointmentStart, :appointmentEnd, now(), now())
         RETURNING id`,
        {
          carrierId,
          driverId: driver.id,
          truckId: truck.id,
          vehiclePlate: truck.plate_number || plateRaw,
          driverName: driver.full_name || driverRaw,
          bookingCode,
          bookingType,
          status: bookingStatus,
          appointmentStart: newAppointment.start,
          appointmentEnd: newAppointment.end,
          gateType,
          description,
        }
      );
      bookingId = inserted.id;
    } else {
      const needsUpdate =
        existing.driver_id !== driver.id ||
        existing.truck_id !== truck.id ||
        existing.status !== bookingStatus ||
        existing.booking_type !== bookingType ||
        existing.description !== description;
      if (needsUpdate) {
        await tQuery(
          `UPDATE bookings
           SET carrier_id = :carrierId, driver_id = :driverId, truck_id = :truckId, vehicle_id = :truckId,
               vehicle_plate = :vehiclePlate, driver_name = :driverName,
               booking_type = :bookingType::booking_type, status = :status::booking_status,
               gate_type = :gateType, description = :description,
               approved_at = CASE WHEN :status IN ('approved','ready') THEN COALESCE(approved_at, now()) ELSE NULL END, updated_at = now()
           WHERE id = :bookingId`,
          {
            bookingId,
            carrierId,
            driverId: driver.id,
            truckId: truck.id,
            vehiclePlate: truck.plate_number || plateRaw,
            driverName: driver.full_name || driverRaw,
            bookingType,
            status: bookingStatus,
            gateType,
            description,
          }
        );
      }
    }

    if (containerNo) {
      const existingLinks = await tQuery('SELECT 1 FROM booking_containers WHERE booking_id = :bookingId LIMIT 1', { bookingId });
      if (!existingLinks.length) {
        const isReefer = Boolean(gb.autoYardSlot?.isReefer || /RF|RH/i.test(gb.containerType || '') || /Reefer/i.test(gb.cargoType || ''));
        const cargoType = isReefer ? 'reefer' : 'general';
        if (!cont) {
          const ctKey = String(gb.containerType || '40HC').trim().toUpperCase();
          const containerTypeId = containerTypes[ctKey] || containerTypes['40HC'] || containerTypeIds[0];
          const [insertedCont] = await tQuery(
            `INSERT INTO containers (container_no, container_type_id, carrier_id, seal_no, cargo_type, status, gross_weight_kg, is_reefer)
             VALUES (:containerNo, :containerTypeId, :carrierId, :sealNo, :cargoType::cargo_type, :contStatus::container_status, :grossWeightKg, :isReefer)
             RETURNING id, container_no, carrier_id`,
            {
              containerNo,
              containerTypeId,
              carrierId,
              sealNo: gb.sealNumber || 'SL-88412',
              cargoType,
              contStatus: bookingType === 'pickup' ? 'in_yard' : 'expected',
              grossWeightKg: Number(gb.grossWeightKg) || 24500,
              isReefer,
            }
          );
          cont = insertedCont;
        }

        const [decl] = await tQuery(
          `INSERT INTO container_declarations (container_id, carrier_id, load_status, cargo_type, gross_weight_kg, customer_name, seal_number)
           VALUES (:containerId, :carrierId, 'full', :cargoType::cargo_type, :grossWeightKg, :customerName, :sealNumber)
           RETURNING id`,
          {
            containerId: cont.id,
            carrierId,
            cargoType,
            grossWeightKg: Number(gb.grossWeightKg) || 24500,
            customerName: gb.company || 'Khách hàng',
            sealNumber: gb.sealNumber || 'SL-88412',
          }
        );

        let visitId = null;
        if (bookingType === 'pickup') {
          visitId = reusableVisit.id;
          await tQuery(
            `INSERT INTO container_visit_access (container_visit_id, carrier_id) VALUES (:visitId, :carrierId) ON CONFLICT DO NOTHING`,
            { visitId, carrierId }
          );
        }

        await tQuery(
          `INSERT INTO booking_containers (booking_id, container_id, declaration_id, container_visit_id)
           VALUES (:bookingId, :containerId, :declarationId, :visitId)`,
          { bookingId, containerId: cont.id, declarationId: decl.id, visitId }
        );
      }
    }

    await linkExport(bookingId);
    // Validate after linking containers, so constraint failures roll back before COMMIT.
    await tQuery('SET CONSTRAINTS ALL IMMEDIATE');
  });
  if (createdDriver) drivers.push(createdDriver);
  if (createdTruck) trucks.push(createdTruck);
}

function extractEportRegistrationTrips(regRows) {
  const activeByKey = new Map();
  const activeByOrderCont = new Map();
  const allActiveTrips = [];
  const closedOrderIds = new Set();

  for (const row of regRows || []) {
    const ordStatus = String(row.orderStatus || '').toUpperCase();
    if (['REJECTED', 'CANCELLED', 'DRAFT'].includes(ordStatus)) {
      if (row.id) closedOrderIds.add(String(row.id));
      if (row.draftId) closedOrderIds.add(String(row.draftId));
      continue;
    }
    const snapshot = row.snapshot || {};
    const content = snapshot.content || {};
    const delivery = content.delivery || {};
    const trips = Array.isArray(delivery.trips) ? delivery.trips : [];
    const lines = Array.isArray(content.lines) ? content.lines : [];
    const conts = Array.isArray(snapshot.containers) ? snapshot.containers : [];
    const flow = String(content.flow || conts[0]?.flow || 'EXPORT').toUpperCase() === 'IMPORT' ? 'IMPORT' : 'EXPORT';
    const isPaid = String(row.paymentStatus || '').toUpperCase() === 'PAID';

    trips.forEach((trip, idx) => {
      const line = lines.find(l => String(l?.sourceContainerId || '') === String(trip?.sourceContainerId || ''));
      const ordCont = conts.find(c => String(c?.sourceContainerId || c?.id || '') === String(trip?.sourceContainerId || ''));
      const rawCont = ordCont?.containerNumber ||
        line?.declaration?.containerNumber ||
        line?.containerNumber ||
        trip?.containerNumber ||
        conts[idx]?.containerNumber ||
        lines[idx]?.declaration?.containerNumber ||
        lines[idx]?.containerNumber ||
        '';
      const containerNo = String(rawCont || '').trim().toUpperCase();
      // Lượt lấy hàng của đơn đã ra cổng: đơn đã thực hiện, không dùng để ghép/tạo lịch cho lượt sau của cùng container.
      if (flow === 'IMPORT' && Array.isArray(row.fulfilledContainers) && row.fulfilledContainers.includes(containerNo)) return;
      const plate = String(trip?.vehicle?.plateNumber || trip?.truckPlate || delivery.truckPlate || '').trim();
      const driver = String(trip?.driver?.fullName || trip?.driverName || delivery.driverName || '').trim();
      if (!containerNo || (!plate && !driver)) return;

      const tripInfo = {
        eportOrderId: String(row.id || row.draftId),
        eportDraftId: row.draftId ? String(row.draftId) : null,
        eportOrderNumber: row.number || '',
        companyId: row.carrierId || null,
        direction: flow,
        exportBookingId: flow === 'EXPORT' && (content.source?.bookingMode === 'LINKED' || snapshot.sourceSnapshot?.verificationStatus === 'SOURCE_LINKED')
          ? content.source?.bookingId || snapshot.sourceSnapshot?.id || null : null,
        containerNo,
        blNumber: ordCont?.blNumber || line?.declaration?.blNumber || content.source?.blNumber || snapshot.sourceSnapshot?.blNumber || null,
        containerType: ordCont?.typeCode || line?.declaration?.isoCode || '40HC',
        sealNumber: ordCont?.sealNumber || line?.declaration?.sealNumber || null,
        grossWeightKg: Number(ordCont?.grossWeightKg || line?.declaration?.weightKg) || 24500,
        driverId: trip?.driver?.id || trip?.driverId || null,
        driverName: driver,
        licenseNumber: trip?.driver?.licenseNumber || trip?.licenseNumber || null,
        phone: trip?.driver?.phone || trip?.driverPhone || content.contactPhone || null,
        driverSnapshot: trip?.driver || null,
        vehicleId: trip?.vehicle?.id || trip?.vehicleId || null,
        licensePlate: plate,
        vehicleSnapshot: trip?.vehicle || null,
        appointmentStart: trip?.appointmentStart || content.plannedAt || null,
        appointmentEnd: trip?.appointmentEnd || null,
        paymentStatus: isPaid ? 'Paid' : 'Unpaid',
        portBillPaid: isPaid,
        approvalStatus: row.approvalStatus,
        status: ['APPROVED', 'NOT_REQUIRED'].includes(String(row.approvalStatus || '').toUpperCase())
          && ['APPROVED', 'RECEIVED', 'CONFIRMED'].includes(ordStatus) ? (isPaid ? 'Ready' : 'Approved') : 'Pending',
      };

      const dirKey = `${flow}:${containerNo}`;
      if (!activeByKey.has(dirKey)) activeByKey.set(dirKey, tripInfo);
      if (!activeByKey.has(containerNo)) activeByKey.set(containerNo, tripInfo);
      if (row.id) activeByOrderCont.set(`${row.id}:${containerNo}`, tripInfo);
      if (row.draftId) activeByOrderCont.set(`${row.draftId}:${containerNo}`, tripInfo);
      allActiveTrips.push(tripInfo);
    });
  }

  return { activeByKey, activeByOrderCont, allActiveTrips, closedOrderIds };
}

async function syncManifestGateBookings({ bookingCode: targetBookingCode } = {}) {
  if (process.env.NODE_ENV === 'test') return;
  try {
    const [manifests, carriers, drivers, trucks, containerTypeRows, eportRegRows] = await Promise.all([
      query(`SELECT id, payload->>'manifestNumber' AS "manifestNumber", payload->'generatedBookings' AS bookings,
               upper(COALESCE(payload->>'direction','IMPORT')) AS "direction",
               (upper(COALESCE(payload->>'vesselStatus','')) IN ('DEPARTED','COMPLETED')
                OR EXISTS (SELECT 1 FROM terminal_vessel_calls t WHERE t.departed_at IS NOT NULL AND (
                  t.call_key='manifest:' || shipping_manifests.id::text
                  OR t.call_key IN (SELECT 'voyage:' || d.doc_key FROM shipping_line_documents d
                    WHERE d.kind='VOYAGE' AND upper(trim(d.data->>'vesselName'))=upper(trim(payload->>'vesselName'))
                      AND upper(trim(d.data->>'voyageNumber'))=upper(trim(payload->>'voyageNumber')))
                  OR t.call_key IN (SELECT 'export:' || v.id::text FROM export_voyages v
                    WHERE upper(trim(v.vessel_name))=upper(trim(payload->>'vesselName'))
                      AND upper(trim(v.voyage_number))=upper(trim(payload->>'voyageNumber')))))
                OR EXISTS (SELECT 1 FROM shipping_line_documents d WHERE d.kind='VOYAGE'
                  AND upper(trim(d.data->>'vesselName'))=upper(trim(payload->>'vesselName'))
                  AND upper(trim(d.data->>'voyageNumber'))=upper(trim(payload->>'voyageNumber'))
                  AND upper(COALESCE(d.data->>'status','')) IN ('DEPARTED','COMPLETED'))
                OR EXISTS (SELECT 1 FROM export_voyages v
                  WHERE upper(trim(v.vessel_name))=upper(trim(payload->>'vesselName'))
                    AND upper(trim(v.voyage_number))=upper(trim(payload->>'voyageNumber'))
                    AND (v.departed_at IS NOT NULL OR v.status='Departed'))) AS "voyageCompleted"
             FROM shipping_manifests
             WHERE (payload->>'portApprovalStatus' = 'PORT_APPROVED' OR payload->>'status' = 'PORT_APPROVED')
               AND jsonb_typeof(payload->'generatedBookings')='array' AND payload->'generatedBookings'<>'[]'::jsonb`),
      query('SELECT id, company_name FROM carriers'),
      query('SELECT id, user_id, carrier_id, full_name, license_number, phone FROM drivers ORDER BY (user_id IS NOT NULL) DESC'),
      query('SELECT id, carrier_id, plate_number FROM trucks'),
      query('SELECT id, code FROM container_types'),
      query(`SELECT r.id, r.draft_id AS "draftId", r.number, r.carrier_id AS "carrierId", r.snapshot,
                    o.status AS "orderStatus", o.approval_status AS "approvalStatus", o.payment_status AS "paymentStatus",
                    -- Đơn lấy hàng nhập đã thực hiện: container của đơn đã ra cổng (lấy hàng) sau khi đơn được xác nhận
                    CASE WHEN upper(COALESCE(r.snapshot->'content'->>'flow','')) = 'IMPORT' THEN (
                      SELECT COALESCE(jsonb_agg(DISTINCT upper(c.container_no)), '[]'::jsonb)
                      FROM gate_transactions g JOIN bookings b ON b.id = g.booking_id
                      JOIN booking_containers bc ON bc.booking_id = b.id JOIN containers c ON c.id = bc.container_id
                      WHERE g.gate_type = 'gate_out' AND g.status = 'completed' AND b.booking_type::text = 'pickup'
                        AND b.carrier_id = r.carrier_id AND g.checked_at >= r.confirmed_at
                        AND upper(c.container_no) IN (
                          SELECT upper(COALESCE(x->>'containerNumber', '')) FROM jsonb_array_elements(COALESCE(r.snapshot->'containers', '[]'::jsonb)) x
                          UNION SELECT upper(COALESCE(l->'declaration'->>'containerNumber', '')) FROM jsonb_array_elements(COALESCE(r.snapshot->'content'->'lines', '[]'::jsonb)) l)
                    ) END AS "fulfilledContainers"
             FROM eport_service_registrations r
             JOIN eport_service_order_states o ON o.draft_id = r.draft_id
             ORDER BY o.updated_at DESC`).catch(() => []),
    ]);

    const containerTypes = {};
    const containerTypeIds = [];
    for (const ct of containerTypeRows) {
      if (ct.code) containerTypes[String(ct.code).trim().toUpperCase()] = ct.id;
      containerTypeIds.push(ct.id);
    }

    const { allActiveTrips, closedOrderIds } = extractEportRegistrationTrips(eportRegRows);
    const context = { carriers, drivers, trucks, containerTypes, containerTypeIds };
    const syncedContainerKeys = new Set();

    for (const manifest of manifests) {
      for (const rawGb of manifest.bookings) {
        if (targetBookingCode && String(rawGb.id || rawGb.bookingCode || "").trim() !== targetBookingCode) continue;
        try {
          let gb = { ...rawGb, sourceManifestId: rawGb.sourceManifestId || manifest.id,
            sourceManifestNumber: rawGb.sourceManifestNumber || manifest.manifestNumber,
            syncDisabled: Boolean(rawGb.syncDisabled || manifest.voyageCompleted) };
          // Tàu nhập đã rời: khách vẫn lấy hàng sau khi tàu rời, nên chỉ mở lại khi container đang có lượt bãi mở
          // của đúng bản khai này và lượt đó chưa có lịch lấy hàng (không tạo lại lịch lấy hàng đã xong trong lịch sử).
          if (gb.syncDisabled && !rawGb.syncDisabled && !['EXPORT', 'XUẤT KHẨU'].includes(manifest.direction)) {
            const pickupNo = String(gb.containerId || gb.containerNumber || '').trim().toUpperCase();
            const [openStay] = pickupNo ? await query(`SELECT 1 FROM container_visits v JOIN containers c ON c.id=v.container_id
                WHERE upper(trim(c.container_no))=:no AND v.visit_status='active' AND v.source_reference IN (:manifestId,:manifestNumber)
                  AND NOT EXISTS(SELECT 1 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
                    WHERE bc.container_visit_id=v.id AND b.booking_type::text='pickup' AND b.status::text NOT IN ('canceled','rejected','expired'))
                LIMIT 1`, { no: pickupNo, manifestId: String(manifest.id || ''), manifestNumber: String(manifest.manifestNumber || '') }) : [];
            if (openStay) gb = { ...gb, syncDisabled: false };
          }
          const contNo = String(gb?.containerId || gb?.containerNumber || '').trim().toUpperCase();
          const dir = (String(gb?.direction || '').toUpperCase() === 'IMPORT' || gb?.operation === 'Pickup') ? 'IMPORT' : 'EXPORT';
          if (contNo) {
            syncedContainerKeys.add(`${dir}:${contNo}`);
            syncedContainerKeys.add(contNo);
          }

          // Match the consignment, not another voyage using the same equipment.
          const matchedEport = matchRegistration(gb, allActiveTrips);
          if (gb.syncDisabled) {
            const sourceBl = String(gb.blNumber || gb.cargoDeclarationId || '').trim().toUpperCase();
            for (const trip of allActiveTrips) {
              if (trip.direction === dir && trip.containerNo === contNo &&
                  (gb.eportOrderId ? [trip.eportOrderId, trip.eportDraftId].includes(String(gb.eportOrderId))
                    : !sourceBl || sourceBl === String(trip.blNumber || '').trim().toUpperCase())) {
                syncedContainerKeys.add(`${trip.eportOrderId}:${dir}:${contNo}`);
              }
            }
            continue;
          }

          if (matchedEport) {
            gb = {
              ...gb,
              transportSubmitted: true,
              eportOrderId: matchedEport.eportOrderId || gb.eportOrderId,
              exportBookingId: matchedEport.exportBookingId || gb.exportBookingId,
              eportOrderNumber: matchedEport.eportOrderNumber || gb.eportOrderNumber,
              companyId: matchedEport.companyId || gb.companyId,
              blNumber: matchedEport.blNumber || gb.blNumber || gb.cargoDeclarationId,
              driverId: matchedEport.driverId || gb.driverId,
              driverName: matchedEport.driverName || gb.driverName,
              licenseNumber: matchedEport.licenseNumber || gb.licenseNumber,
              phone: matchedEport.phone || gb.phone,
              driverSnapshot: matchedEport.driverSnapshot || gb.driverSnapshot,
              vehicleId: matchedEport.vehicleId || gb.vehicleId,
              licensePlate: matchedEport.licensePlate || gb.licensePlate,
              vehiclePlate: matchedEport.licensePlate || gb.vehiclePlate,
              vehicleSnapshot: matchedEport.vehicleSnapshot || gb.vehicleSnapshot,
              appointmentStart: matchedEport.appointmentStart || gb.appointmentStart,
              appointmentEnd: matchedEport.appointmentEnd || gb.appointmentEnd,
              paymentStatus: matchedEport.portBillPaid ? 'Paid' : (gb.paymentStatus || matchedEport.paymentStatus),
              portBillPaid: Boolean(gb.portBillPaid || matchedEport.portBillPaid),
              approvalStatus: matchedEport.approvalStatus,
              status: matchedEport.status,
            };
          } else if (gb?.eportOrderId && closedOrderIds.has(String(gb.eportOrderId))) {
            gb = { ...gb, status: 'Rejected', licensePlate: null, driverName: null, transportSubmitted: false };
          }

          await syncSingleManifestBooking(gb, context);
          if (contNo && gb.eportOrderId) syncedContainerKeys.add(`${gb.eportOrderId}:${dir}:${contNo}`);
        } catch (err) {
          console.warn('[syncManifestGateBookings] Booking sync skipped:', rawGb?.id, err.message);
        }
      }
    }

    // Đồng bộ các đơn ePort đã đặt tài xế & xe nhưng chưa nằm trong generatedBookings của shipping_manifests
    for (const eportTrip of allActiveTrips) {
      if (targetBookingCode) continue;
      const dirKey = `${eportTrip.eportOrderId}:${eportTrip.direction}:${eportTrip.containerNo}`;
      if (syncedContainerKeys.has(dirKey)) continue;
      syncedContainerKeys.add(dirKey);
      const shortOrder = String(eportTrip.eportOrderNumber || eportTrip.eportOrderId || 'EPORT').replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase();
      const contSuffix = eportTrip.containerNo.slice(-4) || '0001';
      const dirTag = eportTrip.direction === 'IMPORT' ? 'IMP' : 'EXP';
      const bookingCode = `BK-${dirTag}-${shortOrder}-${contSuffix}`;
      try {
        await syncSingleManifestBooking({
          id: bookingCode,
          bookingCode,
          status: eportTrip.status,
          transportSubmitted: true,
          direction: eportTrip.direction,
          operation: eportTrip.direction === 'IMPORT' ? 'Pickup' : 'Dropoff',
          containerId: eportTrip.containerNo,
          containerNumber: eportTrip.containerNo,
          containerType: eportTrip.containerType,
          sealNumber: eportTrip.sealNumber,
          grossWeightKg: eportTrip.grossWeightKg,
          blNumber: eportTrip.blNumber,
          companyId: eportTrip.companyId,
          driverId: eportTrip.driverId,
          driverName: eportTrip.driverName,
          licenseNumber: eportTrip.licenseNumber,
          phone: eportTrip.phone,
          driverSnapshot: eportTrip.driverSnapshot,
          vehicleId: eportTrip.vehicleId,
          licensePlate: eportTrip.licensePlate,
          vehiclePlate: eportTrip.licensePlate,
          vehicleSnapshot: eportTrip.vehicleSnapshot,
          appointmentStart: eportTrip.appointmentStart,
          appointmentEnd: eportTrip.appointmentEnd,
          eportOrderId: eportTrip.eportOrderId,
          exportBookingId: eportTrip.exportBookingId,
          eportOrderNumber: eportTrip.eportOrderNumber,
          paymentStatus: eportTrip.paymentStatus,
          portBillPaid: eportTrip.portBillPaid,
          approvalStatus: eportTrip.approvalStatus,
        }, context);
      } catch (err) {
        console.warn('[syncManifestGateBookings] Direct ePort sync skipped:', bookingCode, err.message);
      }
    }
  } catch (err) {
    console.warn('[syncManifestGateBookings] Error:', err.message);
  }
}

async function act(userId, role, bookingId, action, input = {}) {
  const version = expectedVersion(input.expectedVersion);
  return sequelize.transaction(async transaction => {
    if (action === 'call') {
      await admission.lock(transaction);
      if (userId === null && !await admission.automaticEnabled(transaction)) {
        throw fail('Điều phối tự động đang tạm dừng.');
      }
    }
    // Serialize by booking and fleet driver, including concurrent dispatchers.
    const rows = await query(`SELECT b.id,d.user_id AS "userId" FROM bookings b
      JOIN drivers d ON d.id=b.driver_id WHERE b.id=:bookingId `
      + (role === 'Driver' ? 'AND d.user_id=:userId ' : '') + 'FOR UPDATE OF b,d', { bookingId, userId }, transaction);
    if (!rows.length) throw fail('Không tìm thấy booking được giao cho bạn.', 404);
    const [raw] = await query(BOOKING_FIELDS + ' WHERE b.id=:bookingId', { bookingId }, transaction);
    if (!activeBooking(raw)) throw fail('Booking chưa được duyệt hoặc không còn chờ điều phối.');
    const current = raw.dispatch;
    if ((current?.version || 0) !== version) throw fail('Điều phối vừa thay đổi. Vui lòng tải lại trước khi thao tác.');
    // Dùng giờ của database (không dùng giờ máy chủ ứng dụng) để thứ tự lệnh vào cổng không lệch khi hai đồng hồ chênh nhau.
    const [{ now }] = await query('SELECT now() AS now', {}, transaction);
    const state = current?.status === 'withdrawn' ? null : current;
    let status, message = state?.message || null, holdUntil = state?.holdUntil || null;
    let arrivedAt = state?.arrivedAt || now, readyAt = state?.readyAt || null;
    let calledAt = state?.calledAt || null, callExpiresAt = state?.callExpiresAt || null;
    let acknowledgedAt = state?.acknowledgedAt || null;
    if (role === 'Driver') {
      if (action === 'arrive') {
        checkArrival(raw, now);
        if (state) throw fail('Bạn đã xác nhận đến cho booking này.');
        status = 'ready'; readyAt = now;
        message = 'Tài xế xác nhận đã đến khu chờ và sẵn sàng.';
      } else if (action === 'not-ready' && state && ['ready','arrived'].includes(state.status)) {
        status = 'arrived'; readyAt = null;
      } else if (action === 'ready' && state?.status === 'arrived') {
        status = 'ready'; readyAt = now;
      } else if (action === 'acknowledge' && decorate(raw, now).coordination.canAcknowledge) {
        status = 'acknowledged'; acknowledgedAt = now;
        message = 'Lệnh vào cổng đã có hiệu lực tại GATE-01. Làm theo hướng dẫn và kiểm tra tại cổng.';
      } else throw fail('Không thể thực hiện thao tác ở trạng thái hiện tại.');
    } else {
      if (!['Dispatcher','Administrator'].includes(role)) throw fail('Không có quyền điều phối.', 403);
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (note.length > 500) throw fail('Hướng dẫn tối đa 500 ký tự.', 422);
      if (action === 'call') {
        checkCall(raw, now);
        await admission.requireSpace(transaction);
        // Truck lock prevents two different drivers being called with the same truck.
        await query('SELECT id FROM trucks WHERE id=(SELECT truck_id FROM bookings WHERE id=:bookingId) FOR UPDATE', {bookingId}, transaction);
        const others = await query(`SELECT s.booking_id FROM booking_dispatch_state s JOIN bookings b ON b.id=s.booking_id
          WHERE s.booking_id<>:bookingId AND s.status IN ('called','acknowledged')
          AND b.status::text IN ('approved','ready') AND (s.driver_id=:driverId OR
            (b.truck_id IS NOT NULL AND b.truck_id=(SELECT truck_id FROM bookings WHERE id=:bookingId)))
          UNION ALL SELECT b.id FROM bookings b WHERE b.id<>:bookingId
          AND (b.driver_id=:driverId OR (b.truck_id IS NOT NULL AND b.truck_id=(SELECT truck_id FROM bookings WHERE id=:bookingId)))
          AND EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=b.id AND g.gate_type='gate_in' AND g.status='completed' AND NOT EXISTS(SELECT 1 FROM audit_logs closure WHERE closure.target_id=g.booking_id AND closure.action='MANUAL_COMPLETE_FLOW')
            AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=b.id AND x.gate_type='gate_out'
              AND x.status='completed' AND x.checked_at>=g.checked_at))
          LIMIT 1`, { bookingId, driverId: raw.driverId }, transaction);
        if (others.length) throw fail('Tài xế hoặc xe đang có một lệnh gọi khác chưa kết thúc.');
        if (!await admission.assignDestination(bookingId, transaction)) throw fail('Chưa có điểm giao nhận trên bản đồ bãi. Vui lòng kiểm tra cấu hình trước khi gọi xe.');
        status = 'called'; calledAt = now; acknowledgedAt = null; holdUntil = null;
        callExpiresAt = new Date(now.getTime() + POLICY.callResponseMinutes * 60000);
        message = note || 'Điều độ đã gọi bạn. Xác nhận nhận lệnh trong 10 phút và làm theo hướng dẫn của nhân viên cổng.';
      } else if (action === 'delay' && state && ['ready','called','acknowledged'].includes(state.status)) {
        if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 120 || !note) {
          throw fail('Nhập lý do và thời gian chờ từ 1 đến 120 phút.', 422);
        }
        status = 'ready'; holdUntil = new Date(now.getTime() + input.minutes * 60000);
        calledAt = null; callExpiresAt = null; acknowledgedAt = null;
        message = 'Tiếp tục chờ ' + input.minutes + ' phút. ' + note;
      } else if (action === 'release' && state && (['called','acknowledged'].includes(state.status) || state.holdUntil)) {
        status = 'ready'; holdUntil = null; calledAt = null; callExpiresAt = null; acknowledgedAt = null;
        message = note || 'Tiếp tục chờ tại khu chờ. Điều độ sẽ gửi lệnh gọi mới.';
      } else throw fail('Không thể thực hiện thao tác ở trạng thái hiện tại.');
    }
    const eventAction = {call:'called',arrive:'arrived',acknowledge:'acknowledged',delay:'delayed',release:'released'}[action] || action;
    // DB trigger persists notification and outbox in this transaction.
    await query(`INSERT INTO booking_dispatch_state
      (booking_id,driver_id,status,action,arrived_at,ready_at,called_at,call_expires_at,acknowledged_at,hold_until,message,version,updated_by,updated_at)
      VALUES(:bookingId,:driverId,:status,:eventAction,:arrivedAt,:readyAt,:calledAt,:callExpiresAt,:acknowledgedAt,:holdUntil,:message,:nextVersion,:userId,:now)
      ON CONFLICT(booking_id) DO UPDATE SET driver_id=EXCLUDED.driver_id,status=EXCLUDED.status,action=EXCLUDED.action,
        arrived_at=EXCLUDED.arrived_at,ready_at=EXCLUDED.ready_at,called_at=EXCLUDED.called_at,
        call_expires_at=EXCLUDED.call_expires_at,acknowledged_at=EXCLUDED.acknowledged_at,hold_until=EXCLUDED.hold_until,
        message=EXCLUDED.message,version=EXCLUDED.version,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at
      RETURNING booking_id`, {
      bookingId, driverId: raw.driverId, status, eventAction, arrivedAt, readyAt, calledAt, callExpiresAt,
      acknowledgedAt, holdUntil, message, nextVersion: version + 1, userId, now,
    }, transaction);
    const [updated] = await query(BOOKING_FIELDS + ' WHERE b.id=:bookingId', { bookingId }, transaction);
    if (action === 'call' && updated.gateEntryOrder?.status !== 'pending_ack') {
      throw fail('Chưa tạo được lệnh vào cổng. Vui lòng tải lại và gọi xe lại.');
    }
    if (action === 'acknowledge' && updated.gateEntryOrder?.status !== 'active') {
      throw fail('Lệnh vào cổng không còn hiệu lực. Vui lòng yêu cầu điều độ gọi lại.');
    }
    return decorate(updated, now);
  });
}
module.exports = { act, syncManifestGateBookings, extractEportRegistrationTrips };
