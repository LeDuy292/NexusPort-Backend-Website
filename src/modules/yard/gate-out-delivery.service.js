'use strict';

const { Op } = require('sequelize');
const evidenceStorage = require('../../utils/evidenceStorage');
const { v4: uuidv4 } = require('uuid');
const { sequelize } = require('../../config/database');
const { YardGateOutRequest } = require('../../models/YardGateOutRequest');
const shippingLineService = require('../shipping-line/shippingLine.service');
const { assertDriverHandedOver } = require('./gate-out-handover-guard');
const {
  emitContainerReadyForGateOut,
  emitYardFlowStepUpdated,
  emitTripStatusUpdated,
} = require('../../config/socket');

function normalizePlate(plate) {
  if (!plate || typeof plate !== 'string') return '';
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function formatDate(date) {
  const d = new Date(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Bãi xác nhận hoàn tất giao nhận & cho phép xe di chuyển ra Cổng Ra (GATE-02):
 *  - KHÔNG tự ghi gate_transactions(gate_out, completed) và KHÔNG đánh dấu Completed ngay tại đây.
 *  - Chuyển chuyến tài xế (transport_trips) sang 'Container Delivered' để trên App tài xế
 *    chuyển đúng sang bước "Đến cổng ra / Qua cổng ra (Gate Out)".
 *  - Chỉ khi xe thực sự quét biển số & qua Cổng Ra (GATE-02) mới ghi gate_out completed và hoàn thành chuyến.
 */
async function syncReadyForGateOut(containerNo, gateId, userId, eirReferenceNo = null, bookingCode = '', externalTransaction = null) {
  const contNo = String(containerNo || '').trim().toUpperCase();
  if (!contNo) return;
  try {
    let updatedTrip = null;
    const synchronize = async (transaction) => {
      const [gin] = await sequelize.query(`
        SELECT g.id, g.booking_id, g.driver_id, g.truck_id, g.checked_at, b.vehicle_plate, b.booking_type::text AS booking_type
        FROM gate_transactions g JOIN bookings b ON b.id = g.booking_id
        WHERE upper(g.container_number) = :contNo AND g.gate_type = 'gate_in' AND g.status = 'completed'
          AND upper(b.booking_code)=:bookingCode
          AND NOT EXISTS(SELECT 1 FROM gate_transactions x WHERE x.booking_id=g.booking_id
            AND x.gate_type='gate_out' AND x.status='completed' AND x.checked_at>=g.checked_at)
        ORDER BY g.checked_at DESC LIMIT 1 FOR UPDATE OF b`, { replacements: { contNo, bookingCode: String(bookingCode || '').trim().toUpperCase() }, type: 'SELECT', transaction });
      if (!gin) throw Object.assign(new Error('Chưa có lượt Gate In đang hoạt động đúng booking để hoàn tất giao nhận.'), {statusCode:409});

      if (gin.booking_type === 'dropoff') {
        await sequelize.query('SELECT complete_dropoff_yard_position(:bookingId,:containerNo,:actorId)', {
          replacements: { bookingId: gin.booking_id, containerNo: contNo,
            actorId: UUID_RE.test(String(userId || '')) ? userId : null },
          type: 'SELECT', transaction,
        });
      }

      // Xác định mã cổng ra (mặc định GATE-02)
      let outGateCode = 'GATE-02';
      if (UUID_RE.test(String(gateId || ''))) {
        const [g] = await sequelize.query('SELECT code FROM gates WHERE id = :id LIMIT 1', { replacements: { id: gateId }, type: 'SELECT', transaction });
        if (g?.code) outGateCode = g.code;
      } else {
        const [g] = await sequelize.query(`SELECT code FROM gates WHERE is_active AND (code = 'GATE-02' OR name ILIKE '%ra%') ORDER BY (code = 'GATE-02') DESC LIMIT 1`, { type: 'SELECT', transaction });
        if (g?.code) outGateCode = g.code;
      }

      // Đánh dấu booking đã xong giao nhận tại bãi, đang di chuyển ra cổng ra (chưa Completed)
      await sequelize.query(`
        UPDATE bookings
           SET trip_status = 'Container Delivered', updated_at = now()
         WHERE id = :bid
           AND trip_status IS DISTINCT FROM 'Completed'
           AND trip_status IS DISTINCT FROM 'Gate Out Completed'`,
        { replacements: { bid: gin.booking_id }, transaction }
      );

      // Đánh dấu hoàn tất yard_tasks cho booking này để Cổng Ra (GATE-02) cho phép đối soát qua cổng
      await sequelize.query(`
        UPDATE yard_tasks
           SET "Status" = 'Completed', "UpdatedAt" = now()
         WHERE booking_id = :bid AND UPPER(TRIM("ContainerNo")) = :contNo
           AND "IsDeleted" = false
           AND lower("Status") NOT IN ('completed', 'cancelled', 'canceled')`,
        { replacements: { bid: gin.booking_id, contNo }, transaction }
      );

      // Chuyển transport_trips sang 'Container Delivered' -> App tài xế hiện bước tiếp theo: "Qua cổng ra (Gate Out)"
      const [trip] = await sequelize.query(`
        SELECT id, status, driver_id, trip_code, booking_code, container_no
          FROM transport_trips
         WHERE booking_id = :bid
         ORDER BY created_at DESC LIMIT 1`,
        { replacements: { bid: gin.booking_id }, type: 'SELECT', transaction }
      );

      if (trip && !['Container Delivered', 'Gate Out Completed', 'Vehicle Returned', 'Completed', 'Cancelled'].includes(trip.status)) {
        const prevStatus = trip.status;
        await sequelize.query(`
          UPDATE transport_trips
             SET status = 'Container Delivered',
                 arrived_at_yard_at = COALESCE(arrived_at_yard_at, now()),
                 container_delivered_at = COALESCE(container_delivered_at, now()),
                 gate_out_code = COALESCE(NULLIF(gate_out_code, ''), :outGateCode),
                 eir_no = COALESCE(NULLIF(:eirNo, ''), eir_no),
                 updated_at = now()
           WHERE id = :tid`,
          { replacements: { tid: trip.id, outGateCode, eirNo: eirReferenceNo || '' }, transaction }
        );

        await sequelize.query(`
          INSERT INTO transport_trip_history (id, trip_id, from_status, to_status, changed_by, note, changed_at)
          VALUES (:hid, :tid, :fromSt, 'Container Delivered', :uid, :note, now())`,
          {
            replacements: {
              hid: uuidv4(),
              tid: trip.id,
              fromSt: prevStatus,
              uid: UUID_RE.test(String(userId || '')) ? userId : null,
              note: `Bãi đã xác nhận hoàn tất giao nhận — tài xế di chuyển đến cổng ra (${outGateCode}).`,
            },
            transaction,
          }
        );

        updatedTrip = {
          id: trip.id,
          tripCode: trip.trip_code,
          bookingId: gin.booking_id,
          bookingCode: trip.booking_code,
          driverId: trip.driver_id,
          containerNo: trip.container_no || contNo,
          status: 'Container Delivered',
          gateOutCode: outGateCode,
        };
      }
    };
    if (externalTransaction) await synchronize(externalTransaction);
    else await sequelize.transaction(synchronize);

    if (updatedTrip && typeof emitTripStatusUpdated === 'function') {
      const publish = () => emitTripStatusUpdated(updatedTrip, 'Container Delivered');
      if (externalTransaction) externalTransaction.afterCommit(publish);
      else publish();
    }
  } catch (error) {
    console.warn('[Confirm Gate Out] đồng bộ trạng thái đến cổng ra thất bại:', error.message);
    throw error;
  }
}

/**
 * Giải phóng triệt để toạ độ và ô bãi trên Sơ đồ Bãi 2D khi container đã xuất cổng (COMPLETED).
 */
async function releaseYardSlotForGatedOutContainer(containerId, slotCode = null, transaction = undefined) {
  if (!containerId) return;
  const contNo = String(containerId).trim().toUpperCase();
  try {
    // 1. Giải phóng đặt chỗ trong yard_slot_reservations
    await sequelize.query(`
      UPDATE yard_slot_reservations
      SET reserved_to = NOW()
      WHERE container_id IN (
        SELECT id FROM containers WHERE UPPER(TRIM(container_no)) = :contNo
      ) AND reserved_to IS NULL AND reserved_from<=now()
    `, { replacements: { contNo }, transaction });

    // 2. Thu hồi toạ độ container_positions
    await sequelize.query(`
      UPDATE container_positions
      SET is_current = false, removed_at = NOW()
      WHERE container_id IN (
        SELECT id FROM containers WHERE UPPER(TRIM(container_no)) = :contNo
      ) AND is_current = true
    `, { replacements: { contNo }, transaction });

    // 3. Xoá vị trí giữ bãi persistent_yard_reservations
    await sequelize.query(`
      DELETE FROM persistent_yard_reservations
      WHERE UPPER(TRIM(container_no)) = :contNo AND status='occupied'
    `, { replacements: { contNo }, transaction });

    // 5. Cập nhật ô bãi yard_slots -> empty
    if (slotCode) {
      const parts = String(slotCode).split(/[-.]/);
      if (parts.length >= 4) {
        const blk = parts[0];
        const bay = parseInt(parts[1], 10);
        const row = parseInt(parts[2], 10);
        const tier = parseInt(parts[3], 10);
        await sequelize.query(`
          UPDATE yard_slots
          SET status = 'empty'
          WHERE block_id IN (SELECT id FROM yard_blocks WHERE code = :blk)
            AND bay = :bay AND row_no = :row AND tier = :tier
            AND NOT EXISTS(SELECT 1 FROM container_positions p WHERE p.slot_id=yard_slots.id AND p.is_current)
            AND NOT EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=yard_slots.id AND r.reserved_to IS NULL)
        `, { replacements: { blk, bay, row, tier }, transaction });
      }
    }

    // Đồng thời giải phóng bất kỳ slot nào từng gán cho container này nếu không còn ai giữ
    await sequelize.query(`
      UPDATE yard_slots
      SET status = 'empty'
      WHERE id IN (
        SELECT slot_id FROM yard_slot_reservations
        WHERE container_id IN (
          SELECT id FROM containers WHERE UPPER(TRIM(container_no)) = :contNo
        )
      ) AND NOT EXISTS (
        SELECT 1 FROM yard_slot_reservations r2
        WHERE r2.slot_id = yard_slots.id AND r2.reserved_to IS NULL
      ) AND NOT EXISTS (
        SELECT 1 FROM container_positions cp2
        WHERE cp2.slot_id = yard_slots.id AND cp2.is_current = true
      )
    `, { replacements: { contNo }, transaction });

    console.log(`[GateOutDelivery] Đã giải phóng hoàn toàn vị trí ô bãi cho container ${contNo}`);
  } catch (err) {
    console.error(`[GateOutDelivery] Lỗi giải phóng ô bãi cho ${contNo}:`, err.message);
    throw err;
  }
}

class GateOutDeliveryService {
  /**
   * 1. Kiểm tra 5 điều kiện tại cổng vào theo thời gian thực (kiểm tra lại, không dùng kết quả cũ).
   * Quy tắc:
   * - Một container chỉ giao một lần; sau khi Đã ra cổng không giao lại.
   * - Mọi từ chối phải có lý do cụ thể hiển thị cho tài xế và chủ hàng.
   */
  async checkEligibility({ containerId, bookingCode, truckPlate, driverName }) {
    const cleanContId = (containerId || '').toUpperCase().trim();
    const cleanBooking = (bookingCode || '').trim();
    const cleanPlate = (truckPlate || '').trim();
    const cleanDriver = (driverName || '').trim();

    // 1. Tìm yêu cầu bãi tương ứng nếu có
    let yardReq = null;
    if (cleanContId) {
      yardReq = await YardGateOutRequest.findOne({
        where: { container_id: cleanContId },
        order: [['created_at', 'DESC']],
      });
    }
    if (!yardReq && cleanBooking) {
      yardReq = await YardGateOutRequest.findOne({
        where: { booking_code: cleanBooking },
        order: [['created_at', 'DESC']],
      });
    }

    // 2. Kiểm tra quy tắc bất biến: Một container chỉ giao một lần; sau khi Đã ra cổng không giao lại
    // COMPLETED chỉ được đặt khi xác nhận xe RA CỔNG (confirmGateOutExit) => container đã giao xong, không kiểm tra lại.
    if (yardReq && (yardReq.status === 'COMPLETED' || yardReq.status === 'GATED_OUT')) {
      return {
        eligible: false,
        rejectionReason: `Container ${cleanContId || yardReq.container_id} đã hoàn tất xuất cảng trước đó (Đã ra cổng). Quy tắc an toàn Cảng Tiên Sa: Một container chỉ giao một lần, không giao lại.`,
        status: 'ALREADY_GATED_OUT',
        checks: {
          singleDeliveryCheck: { pass: false, reason: 'Container đã xuất cổng trước đó' },
          edoValid: { pass: false, reason: 'Đã hoàn thành vòng đời giao nhận' },
          paymentValid: { pass: false, reason: 'Đã hoàn thành' },
          timeSlotValid: { pass: false, reason: 'Đã hoàn thành' },
          vehicleDriverValid: { pass: false, reason: 'Đã hoàn thành' },
          containerReady: { pass: false, reason: 'Đã rời bãi cảng' },
        },
        yardRequest: yardReq ? yardReq.toJSON() : null,
      };
    }

    // Kiểm tra trực tiếp trong eir_transactions xem đã có phiếu xuất cổng hoàn tất chưa
    if (cleanContId) {
      const [existingCompletedEir] = await sequelize.query(`
        SELECT reference_no, plate_number, check_out_at, issued_at 
        FROM eir_transactions 
        WHERE (raw_payload->>'containerNumber' = :contId OR location_code = :contId)
          AND activity = 'out' 
          AND eir_status = 'issued' 
          AND check_out_at IS NOT NULL
        LIMIT 1
      `, { replacements: { contId: cleanContId }, type: sequelize.QueryTypes.SELECT });

      if (existingCompletedEir) {
        return {
          eligible: false,
          rejectionReason: `Container ${cleanContId} đã xuất cảng vào lúc ${new Date(existingCompletedEir.check_out_at).toLocaleString('vi-VN')} theo phiếu ${existingCompletedEir.reference_no}. Theo quy tắc, container không được phép giao lại.`,
          status: 'ALREADY_GATED_OUT',
          checks: {
            singleDeliveryCheck: { pass: false, reason: `Đã ra cổng lúc ${existingCompletedEir.check_out_at}` },
            edoValid: { pass: false, reason: 'Hết hiệu lực sau khi xuất cổng' },
            paymentValid: { pass: false, reason: 'Đã hoàn tất' },
            timeSlotValid: { pass: false, reason: 'Đã hoàn tất' },
            vehicleDriverValid: { pass: false, reason: 'Đã hoàn tất' },
            containerReady: { pass: false, reason: 'Đã rời khỏi bãi cảng' },
          },
          eirReference: existingCompletedEir.reference_no,
        };
      }
    }

    const checks = {};
    const failureReasons = [];

    // Dữ liệu thật của booking: chiều nhập/xuất, khung giờ hẹn, thời điểm xe qua cổng vào
    const [bookingInfo] = await sequelize.query(`
      SELECT b.booking_type::text AS "bookingType", b.appointment_start AS "appointmentStart", b.appointment_end AS "appointmentEnd",
             (SELECT max(g.checked_at) FROM gate_transactions g WHERE g.booking_id = b.id AND g.gate_type = 'gate_in' AND g.status = 'completed') AS "gateInAt"
        FROM bookings b
       WHERE b.booking_code = :code
          OR b.id IN (SELECT bc.booking_id FROM booking_containers bc JOIN containers c ON c.id = bc.container_id
                       WHERE UPPER(c.container_no) = :cont)
       ORDER BY (b.booking_code = :code) DESC, b.created_at DESC LIMIT 1`,
      { replacements: { code: cleanBooking || yardReq?.booking_code || '', cont: cleanContId || yardReq?.container_id || '' }, type: sequelize.QueryTypes.SELECT });
    const isExportFlow = bookingInfo?.bookingType === 'dropoff';

    // ── ĐIỀU KIỆN 1: Container Sẵn sàng giải phóng (e-D/O còn hiệu lực, không bị giữ) ──
    const targetCont = cleanContId || yardReq?.container_id || 'CAIU1234567';
    if (isExportFlow) {
      // Chiều xuất (hạ container) không phát hành e-D/O: chỉ chiều nhập mới có.
      checks.edoValid = { pass: true, status: 'NOT_REQUIRED', reason: 'Chiều xuất không sử dụng e-D/O.' };
    } else if (yardReq?.status === 'CANCELLED_EDO_HELD') {
      checks.edoValid = {
        pass: false,
        status: 'EDO_HELD',
        reason: 'Lệnh e-DO bị cơ quan Hải quan / Hãng tàu áp cờ tạm giữ phút chót (EDoHeld). Phương tiện bị chặn, hủy giao hàng!',
      };
      failureReasons.push(`[e-D/O]: ${checks.edoValid.reason}`);
    } else {
      const edoResult = await shippingLineService.verifyEdoForGateOut(targetCont);
      if (!edoResult.canGateOut) {
        checks.edoValid = {
          pass: false,
          status: edoResult.status,
          reason: edoResult.reason || 'Lệnh giao hàng e-D/O không hợp lệ hoặc đã hết hạn',
        };
        failureReasons.push(`[e-D/O]: ${checks.edoValid.reason}`);
      } else {
        checks.edoValid = {
          pass: true,
          status: 'EDO_VALID',
          reason: 'Lệnh giao hàng điện tử (e-D/O) hợp lệ, còn hiệu lực và đã hoàn tất thủ tục hải quan.',
          edo: edoResult.edo,
        };
      }
    }

    // ── ĐIỀU KIỆN 2: Lệnh lấy hàng đã thanh toán ──
    // Trong nghiệp vụ cảng Tiên Sa, phí nâng hạ bãi & cước dịch vụ phải được thanh toán trước
    const [paidOrder] = await sequelize.query(`
      SELECT os.payment_status AS "paymentStatus"
        FROM eport_service_drafts d
        JOIN eport_service_order_states os ON os.draft_id = d.id
       WHERE os.status NOT IN ('CANCELLED', 'REJECTED')
         AND d.content->'lines' @> jsonb_build_array(jsonb_build_object('declaration', jsonb_build_object('containerNumber', :cont::text)))
       ORDER BY (os.payment_status IN ('PAID', 'NOT_REQUIRED')) DESC, os.updated_at DESC LIMIT 1`,
      { replacements: { cont: targetCont }, type: sequelize.QueryTypes.SELECT });
    const payState = paidOrder?.paymentStatus || null;
    const isPaid = payState === 'PAID' || payState === 'NOT_REQUIRED';
    if (!isPaid) {
      checks.paymentValid = {
        pass: false,
        status: payState || 'NO_ORDER',
        reason: payState
          ? 'Đơn dịch vụ của container này chưa thanh toán phí nâng hạ / lưu bãi. Vui lòng thanh toán trước khi giao nhận.'
          : 'Container này chưa có đơn dịch vụ ePort nào để đối chiếu thanh toán.',
      };
      failureReasons.push(`[Thanh toán]: ${checks.paymentValid.reason}`);
    } else {
      checks.paymentValid = {
        pass: true,
        status: payState,
        reason: payState === 'PAID' ? 'Đơn dịch vụ đã thanh toán đầy đủ cước nâng hạ và phí lưu bãi.' : 'Đơn dịch vụ không phát sinh khoản phải thanh toán.',
      };
    }

    // ── ĐIỀU KIỆN 3: Đúng khung giờ hoặc nằm trong cửa sổ cho phép (±60 phút) ──
    // Đối chiếu giờ hẹn của xe
    let inWindow = true;
    let windowReason = 'Xe đến đúng khung giờ đăng ký hoặc nằm trong cửa sổ cho phép (±60 phút).';
    if (bookingInfo?.appointmentStart && bookingInfo?.appointmentEnd) {
      const arrival = new Date(bookingInfo.gateInAt || Date.now()).getTime();
      const from = new Date(bookingInfo.appointmentStart).getTime() - 60 * 60000;
      const to = new Date(bookingInfo.appointmentEnd).getTime() + 60 * 60000;
      if (arrival < from || arrival > to) {
        const detail = `Xe qua cổng lúc ${new Date(arrival).toLocaleString('vi-VN')}, khung giờ hẹn ${new Date(bookingInfo.appointmentStart).toLocaleString('vi-VN')} – ${new Date(bookingInfo.appointmentEnd).toLocaleString('vi-VN')} (±60 phút).`;
        if (bookingInfo.gateInAt) {
          // Cổng đã cho xe vào (hoặc có ngoại lệ được duyệt): bãi chỉ ghi nhận, không chặn giao nhận.
          windowReason = `Lệch khung giờ hẹn nhưng cổng đã cho xe vào. ${detail}`;
        } else {
          inWindow = false;
          windowReason = `Xe chưa vào cổng và đang ngoài khung giờ hẹn. ${detail}`;
          failureReasons.push(`[Khung giờ]: ${windowReason}`);
        }
      }
    } else {
      windowReason = 'Chưa có khung giờ hẹn trên booking để đối chiếu.';
    }
    checks.timeSlotValid = {
      pass: inWindow,
      status: inWindow ? 'IN_WINDOW' : 'OUT_OF_WINDOW',
      reason: windowReason,
    };

    // ── ĐIỀU KIỆN 4: Biển số xe và tài xế khớp lệnh ──
    let vehicleMatch = true;
    let driverMatch = true;
    let matchReason = 'Biển số xe và thông tin tài xế khớp chính xác với thông tin đăng ký trên lệnh.';

    if (cleanPlate && yardReq?.truck_plate) {
      const normInputPlate = normalizePlate(cleanPlate);
      const normRegisteredPlate = normalizePlate(yardReq.truck_plate);
      if (normInputPlate !== normRegisteredPlate) {
        vehicleMatch = false;
        const msg = `Biển số xe thực tế (${cleanPlate}) không khớp với biển số đã đăng ký trên lệnh (${yardReq.truck_plate}).`;
        failureReasons.push(`[Xe sai]: ${msg}`);
      }
    }

    if (cleanDriver && yardReq?.driver_name) {
      const d1 = cleanDriver.toLowerCase();
      const d2 = yardReq.driver_name.toLowerCase();
      if (!d1.includes(d2) && !d2.includes(d1)) {
        driverMatch = false;
        const msg = `Tài xế thực tế (${cleanDriver}) không khớp với tài xế đã đăng ký trên lệnh (${yardReq.driver_name}).`;
        failureReasons.push(`[Tài xế sai]: ${msg}`);
      }
    }

    checks.vehicleDriverValid = {
      pass: vehicleMatch && driverMatch,
      status: (vehicleMatch && driverMatch) ? 'MATCHED' : 'MISMATCH',
      reason: (vehicleMatch && driverMatch)
        ? matchReason
        : 'Xe sai hoặc tài xế sai so với lệnh đăng ký. Yêu cầu cập nhật lệnh trước khi vào bãi.',
    };

    // ── ĐIỀU KIỆN 5: Container đã Sẵn sàng giao ──
    let containerReady = true;
    let yardReadyReason = 'Container sẵn sàng tại ô bãi chỉ định, không có chướng ngại vật.';
    if (yardReq) {
      // Dùng số cont chắn thực tế từ bản đồ bãi; cột blocking_containers chỉ là fallback khi không tra được ô
      const realBlocking = await require('./yard.service').countRealBlockingContainers(yardReq);
      const blockingCount = realBlocking !== null ? realBlocking : (yardReq.blocking_containers || 0);
      yardReq.blocking_containers = blockingCount;
      if (blockingCount > 0) {
        containerReady = false;
        yardReadyReason = `Container hiện đang bị ${blockingCount} container khác đè phía trên. RTG đang tiến hành đảo chuyển, dự kiến 15 phút.`;
        failureReasons.push(`[Ô bãi]: ${yardReadyReason}`);
      } else {
        yardReadyReason = `Container đã sẵn sàng tại vị trí ô bãi ${yardReq.yard_slot} (Khu ${yardReq.yard_block}, Dãy ${yardReq.yard_bay}, Tầng ${yardReq.yard_tier}).`;
      }
    }

    checks.containerReady = {
      pass: containerReady,
      status: containerReady ? 'READY' : 'WAITING_YARD_READY',
      reason: yardReadyReason,
    };

    // ── Phí đảo container, phí hư hỏng và phí điện cont lạnh: phải thanh toán đủ trước khi ra cổng ──
    await require('./yard-shifting-charges').syncPowerCharges(targetCont).catch(() => 0);
    const unpaidCharges = await require('./yard-shifting-charges').unpaidForContainer(targetCont);
    if (unpaidCharges.shiftingCount > 0) {
      const text = `Còn ${unpaidCharges.shiftingCount} khoản phí đảo container chưa thanh toán (${unpaidCharges.shiftingAmount.toLocaleString('vi-VN')} đ). Transport Company cần thanh toán đủ trước khi ra cổng.`;
      checks.shiftingFeeValid = { pass: false, status: 'UNPAID', reason: text, amount: unpaidCharges.shiftingAmount, count: unpaidCharges.shiftingCount, codes: unpaidCharges.shiftingCodes };
      failureReasons.push(`[Phí đảo container]: ${text}`);
    } else {
      checks.shiftingFeeValid = { pass: true, status: 'PAID', reason: 'Không có phí đảo container chưa thanh toán.' };
    }

    const pendingDamage = await require('./yard-incidents').pendingDamageApprovals(targetCont);
    if (unpaidCharges.damageCount === 0 && pendingDamage.length > 0) {
      const pendText = `Container có ${pendingDamage.length} báo cáo hư hỏng (${pendingDamage.map((p) => p.code).join(', ')}) đang chờ Dispatcher duyệt phí. Chưa cho ra cổng đến khi Dispatcher quyết định.`;
      checks.damageFeeValid = { pass: false, status: 'PENDING_APPROVAL', reason: pendText, codes: pendingDamage.map((p) => p.code) };
      failureReasons.push(`[Phí hư hỏng container]: ${pendText}`);
    } else if (unpaidCharges.damageCount > 0) {
      const dmgText = `Còn ${unpaidCharges.damageCount} khoản phí hư hỏng container chưa thanh toán (${unpaidCharges.damageAmount.toLocaleString('vi-VN')} đ). Đã gửi yêu cầu thanh toán về Công ty vận tải; chỉ được xuất cổng sau khi thanh toán đủ.`;
      checks.damageFeeValid = {
        pass: false,
        status: 'UNPAID',
        reason: dmgText,
        amount: unpaidCharges.damageAmount,
        count: unpaidCharges.damageCount,
        codes: unpaidCharges.damageCodes,
        reasons: unpaidCharges.damageReasons,
      };
      failureReasons.push(`[Phí hư hỏng container]: ${dmgText}`);
    } else {
      checks.damageFeeValid = { pass: true, status: 'PAID', reason: 'Không có phí hư hỏng container chưa thanh toán.' };
    }

    if (unpaidCharges.powerCount > 0) {
      const powerText = `Còn ${unpaidCharges.powerCount} khoản phí điện container lạnh (cấp điện quá hạn lưu bãi) chưa thanh toán (${unpaidCharges.powerAmount.toLocaleString('vi-VN')} đ). Công ty vận tải cần thanh toán đủ trước khi ra cổng.`;
      checks.powerFeeValid = { pass: false, status: 'UNPAID', reason: powerText, amount: unpaidCharges.powerAmount, count: unpaidCharges.powerCount, codes: unpaidCharges.powerCodes, reasons: unpaidCharges.powerReasons };
      failureReasons.push(`[Phí điện container lạnh]: ${powerText}`);
    } else {
      checks.powerFeeValid = { pass: true, status: 'PAID', reason: 'Không có phí điện container lạnh chưa thanh toán.' };
    }

    if (unpaidCharges.storageCount > 0) {
      const storageText = `Còn ${unpaidCharges.storageCount} khoản phí lưu bãi do rớt tàu chưa thanh toán (${unpaidCharges.storageAmount.toLocaleString('vi-VN')} đ: ${unpaidCharges.storageCodes.join(', ')}). Chủ hàng cần thanh toán trước khi lấy hàng ra cổng.`;
      checks.storageFeeValid = { pass: false, status: 'UNPAID', reason: storageText, amount: unpaidCharges.storageAmount, count: unpaidCharges.storageCount, codes: unpaidCharges.storageCodes };
      failureReasons.push(`[Phí lưu bãi rớt tàu]: ${storageText}`);
    } else {
      checks.storageFeeValid = { pass: true, status: 'PAID', reason: 'Không có phí lưu bãi do rớt tàu chưa thanh toán.' };
    }

    const eligible = failureReasons.length === 0;

    return {
      success: true,
      eligible,
      rejectionReason: eligible ? null : failureReasons.join(' | '),
      checks,
      yardRequest: yardReq ? {
        id: yardReq.id,
        containerId: yardReq.container_id,
        bookingCode: yardReq.booking_code,
        truckPlate: yardReq.truck_plate,
        driverName: yardReq.driver_name,
        yardSlot: yardReq.yard_slot,
        yardBlock: yardReq.yard_block,
        yardBay: yardReq.yard_bay,
        yardRow: yardReq.yard_row,
        yardTier: yardReq.yard_tier,
        rtgCrane: yardReq.rtg_crane,
        sealNumber: yardReq.seal_number,
        status: yardReq.status,
        flowStep: yardReq.flow_step,
        condition: yardReq.condition,
        blockingContainers: yardReq.blocking_containers,
      } : null,
    };
  }

  /**
   * 2. Lập EIR điện tử (hướng ra) & xác nhận hoàn tất đối soát hiện trường.
   * Quy tắc: EIR không sửa sau khi lập, chỉ bổ sung ghi chú.
   * Lưu vào eir_transactions với activity = 'out', eir_status = 'issued'.
   */
  async issueGateOutEir({
    yardRequestId,
    containerId,
    sealNumber,
    condition,
    hasDamage = false,
    damageDetails = [],
    damagePhotos = [],
    truckPlate,
    driverName,
    remarks = '',
    terminalSignatory,
    driverSignatory,
    emptyReturnPlace,
    userId,
  }) {
    // 1. Tìm yêu cầu bãi
    let yardReq = null;
    if (yardRequestId) {
      yardReq = await YardGateOutRequest.findByPk(yardRequestId);
    }
    if (!yardReq && containerId) {
      yardReq = await YardGateOutRequest.findOne({
        where: { container_id: containerId.toUpperCase().trim() },
        order: [['created_at', 'DESC']],
      });
    }

    if (!yardReq) {
      const err = new Error('Không tìm thấy yêu cầu xuất container bãi để lập phiếu EIR.');
      err.statusCode = 404;
      throw err;
    }

    await assertDriverHandedOver(yardReq.container_id, yardReq.booking_code);
    // Container lạnh: phải rút điện và thanh toán phí điện (nếu cấp điện quá hạn lưu bãi) trước khi phát hành e-EIR
    await require('./reefer-power-guard').assertReeferUnplugged(yardReq.container_id);
    {
      const charges = require('./yard-shifting-charges');
      await charges.syncPowerCharges(yardReq.container_id).catch(() => 0);
      const unpaid = await charges.unpaidForContainer(yardReq.container_id);
      if (unpaid.storageCount > 0) {
        const err = new Error(`Container ${yardReq.container_id} còn phí lưu bãi do rớt tàu chưa thanh toán (${unpaid.storageAmount.toLocaleString('vi-VN')} đ: ${unpaid.storageCodes.join(', ')}). Chủ hàng cần thanh toán trước khi giao container.`);
        err.statusCode = 409;
        err.code = 'ROLLOVER_STORAGE_FEE_UNPAID';
        throw err;
      }
      if (unpaid.powerCount > 0) {
        const err = new Error(`Container lạnh ${yardReq.container_id} còn ${unpaid.powerCount} khoản phí điện (cấp điện quá hạn lưu bãi) chưa thanh toán: ${unpaid.powerAmount.toLocaleString('vi-VN')} đ. Công ty vận tải cần thanh toán trước khi phát hành phiếu e-EIR.`);
        err.statusCode = 409;
        err.code = 'REEFER_POWER_FEE_UNPAID';
        throw err;
      }
    }

    // Khóa bất biến: Không cho phép chỉnh sửa hoặc cấp lại phiếu e-EIR khi đã phát hành/in
    if (yardReq.flow_step >= 4 || yardReq.status === 'READY_FOR_GATE_OUT' || yardReq.status === 'COMPLETED') {
      const existingRef = yardReq.note?.match(/EIR-OUT-[A-Z0-9-]+/)?.[0] || 'EIR-RELEASED';
      const err = new Error(`Phiếu giao nhận e-EIR (${existingRef}) đã được phát hành và khóa bất biến theo chuẩn pháp lý TOS Cảng Tiên Sa. Không được phép chỉnh sửa hoặc cấp lại.`);
      err.statusCode = 400;
      throw err;
    }

    // 2. Tạo mã số phiếu EIR bất biến
    const now = new Date();
    const dateStr = formatDate(now);
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    const referenceNo = `EIR-OUT-${dateStr}-${randomHex}`;

    // 3. Chuẩn bị thông tin đối soát
    const finalTruck = truckPlate || yardReq.truck_plate;
    const finalDriver = driverName || yardReq.driver_name;
    const finalSeal = sealNumber || yardReq.seal_number;
    const finalCondition = hasDamage ? 'Phát hiện hư hỏng vỏ cont (Có biên bản hình ảnh đính kèm)' : (condition || yardReq.condition || 'Tốt (Không Hư Hỏng)');
    const finalDepot = emptyReturnPlace || null;
    const termSign = terminalSignatory || null;
    const drivSign = driverSignatory || finalDriver || null;

    let deliveryOrder = null;

    // 4. Lưu phiếu EIR vào bảng eir_transactions (Bất biến)
    const rawPayload = {
      eDoNo: deliveryOrder?.do_number || null,
      eDoValidUntil: deliveryOrder?.valid_until || null,
      driverPhone: yardReq.driver_phone || null,
      jobType: 'Giao hàng nhập (Delivery - lấy hàng nguyên ra khỏi bãi)',
      containerNumber: yardReq.container_id,
      containerType: yardReq.container_type,
      cargoType: yardReq.cargo_type,
      sealNumber: finalSeal,
      condition: finalCondition,
      hasDamage: Boolean(hasDamage),
      damageDetails: Array.isArray(damageDetails) ? damageDetails : [],
      damagePhotos: await evidenceStorage.storeAll(damagePhotos, 'eir-damage'),
      yardSlot: yardReq.yard_slot,
      yardBlock: yardReq.yard_block,
      rtgCrane: yardReq.rtg_crane,
      rtgOperator: yardReq.rtg_operator,
      terminalSignatory: termSign,
      transportationSignatory: drivSign,
      emptyReturnDepot: finalDepot,
      detentionFreeDays: 3,
      inspectionTimestamp: now.toISOString(),
      qrData: `NXP-EIR|${referenceNo}|${finalTruck}|${now.toISOString()}`,
      immutableRule: 'Phiếu giao nhận EIR điện tử có giá trị pháp lý, không được chỉnh sửa sau khi phát hành. Mọi bổ sung chỉ thực hiện qua phụ lục ghi chú.',
    };

    const persisted = await require('./persist-yard-eir').persistYardEir(yardReq, {
      reference: referenceNo, truck: finalTruck, seal: finalSeal, condition: finalCondition,
      hasDamage, remarks, depot: finalDepot, terminalSign: termSign, driverSign: drivSign,
      userId, payload: rawPayload,
    }, {
      sequelize, verifyEdo: (number, options) => shippingLineService.verifyEdoForGateOut(number, options),
    });
    deliveryOrder = persisted.deliveryOrder;
    Object.assign(rawPayload, persisted.payload);
    // 5b. Nếu có hư hỏng vỏ container ghi nhận ngay tại bước Chuẩn bị xuất cổng -> tạo báo cáo hư hỏng & tính phí chiều xuất (chống trùng trong 2h)
    let damageCharge = null;
    if (hasDamage && yardReq.container_id) {
      try {
        const sc = require('./yard-shifting-charges');
        const existingUnpaid = await sc.unpaidForContainer(yardReq.container_id);
        const pendingDamage = await require('./yard-incidents').pendingDamageApprovals(yardReq.container_id);
        if (existingUnpaid.damageCount === 0 && pendingDamage.length === 0) {
          const firstDmg = Array.isArray(damageDetails) && damageDetails[0] ? damageDetails[0] : {};
          const rawSev = String(firstDmg.severity || '').toLowerCase();
          const sevApi = rawSev.includes('nghiêm') || rawSev.includes('critical') ? 'CRITICAL'
            : rawSev.includes('nặng') || rawSev.includes('high') || rawSev.includes('severe') ? 'HIGH'
              : rawSev.includes('nhẹ') || rawSev.includes('low') || rawSev.includes('light') ? 'LOW'
                : 'MEDIUM';
          const desc = String(firstDmg.description || remarks || 'Hư hỏng vỏ container phát hiện tại bước chuẩn bị xuất cổng').trim();
          const incReport = await require('./yard-incidents').createReport(
            { id: userId || null, fullName: termSign },
            {
              type: 'Hư hỏng container: Kiểm tra xuất cổng',
              severity: sevApi,
              location: yardReq.yard_slot ? `Ô bãi ${yardReq.yard_slot}` : 'Khu vực chuẩn bị xuất cổng',
              containerNo: yardReq.container_id,
              description: desc.length >= 5 ? desc : 'Hư hỏng vỏ container phát hiện tại bước chuẩn bị xuất cổng',
              photos: Array.isArray(damagePhotos) ? damagePhotos.slice(0, 6) : [],
              details: {
                kind: 'CONTAINER_DAMAGE',
                damageType: 'Kiểm tra xuất cổng',
              },
            },
          );
          damageCharge = incReport?.damageCharge || null;
        }
      } catch (err) {
        console.warn('[EIR Issue] Không tạo được báo cáo/phí hư hỏng tự động:', err.message);
      }
    }

    // 5c. Tự động gửi phiếu e-EIR về cho Công ty vận tải (Thông báo trong hệ thống + Socket.IO + Email)
    let sentToCarrier = null;
    try {
      const [carrierRow] = await sequelize.query(
        `SELECT ca.id, ca.company_name AS "companyName", ca.tax_code AS "taxCode", ca.email AS "companyEmail",
                b.booking_type::text AS "bookingType", b.booking_code AS "bookingCode"
           FROM bookings b
           JOIN carriers ca ON ca.id = b.carrier_id
          WHERE (b.booking_code = :bcode AND :bcode IS NOT NULL)
             OR EXISTS (
                  SELECT 1 FROM booking_containers bc
                  JOIN containers c ON c.id = bc.container_id
                  WHERE bc.booking_id = b.id AND UPPER(c.container_no) = UPPER(:contNo)
                )
          ORDER BY (b.booking_code = :bcode) DESC, b.created_at DESC
          LIMIT 1`,
        {
          replacements: { bcode: yardReq.booking_code || null, contNo: yardReq.container_id || '' },
          type: sequelize.QueryTypes.SELECT,
        },
      );

      if (carrierRow?.id) {
        const direction = carrierRow.bookingType === 'dropoff' ? 'export' : 'import';
        const recipientRole = direction === 'export' ? 'shipper' : 'consignee';
        const notifTitle = `Phiếu e-EIR ${referenceNo} — Container ${yardReq.container_id}`;
        const notifMessage = `Cảng Quốc tế Tiên Sa đã phát hành phiếu giao nhận container điện tử ${referenceNo} cho container ${yardReq.container_id} (Booking ${carrierRow.bookingCode || yardReq.booking_code || '—'}, xe ${finalTruck}, tài xế ${finalDriver}, seal ${finalSeal}). Tình trạng vỏ: ${finalCondition}.`;
        const actionUrl = `/carrier-eir?eir=${encodeURIComponent(referenceNo)}`;
        const notifData = {
          eirNo: referenceNo,
          referenceNo,
          containerNo: yardReq.container_id,
          bookingCode: carrierRow.bookingCode || yardReq.booking_code || null,
          truckPlate: finalTruck,
          driverName: finalDriver,
          sealNumber: finalSeal,
          yardSlot: yardReq.yard_slot,
          condition: finalCondition,
          hasDamage: Boolean(hasDamage),
          issuedAt: now.toISOString(),
        };

        await sequelize.query(
          `INSERT INTO cargo_notifications (
             recipient_company_id, company_tax_code, recipient_role, event_type, direction,
             priority, title, message, data, action_type, action_label, action_url,
             document_type, document_id, dedup_key, created_at
           ) VALUES (
             :company, :tax, :role, 'EirIssued', :direction,
             :priority, :title, :message, CAST(:data AS jsonb), 'view_eir', 'Xem phiếu e-EIR', :actionUrl,
             'EIR', :docId, :dedup, NOW()
           ) ON CONFLICT DO NOTHING`,
          {
            replacements: {
              company: carrierRow.id,
              tax: carrierRow.taxCode || null,
              role: recipientRole,
              direction,
              priority: hasDamage ? 'urgent' : 'normal',
              title: notifTitle,
              message: notifMessage,
              data: JSON.stringify(notifData),
              actionUrl,
              docId: referenceNo,
              dedup: `eir-issued:${referenceNo}`,
            },
          },
        );

        const carrierUsers = await sequelize.query(
          `SELECT u.id, u.email FROM carrier_users cu JOIN users u ON u.id = cu.user_id WHERE cu.carrier_id = :cid AND u.is_active = true`,
          { replacements: { cid: carrierRow.id }, type: sequelize.QueryTypes.SELECT },
        ).catch(() => []);

        const { getIO } = require('../../config/socket');
        const io = getIO && getIO();
        if (io) {
          const rtPayload = {
            eventType: 'EirIssued',
            title: notifTitle,
            message: notifMessage,
            actionUrl,
            documentType: 'EIR',
            documentId: referenceNo,
            data: notifData,
            createdAt: now.toISOString(),
          };
          io.to(`company:${carrierRow.id}`).emit('cargo_notification:new', rtPayload);
          for (const u of carrierUsers) {
            io.to(`user:${u.id}`).emit('cargo_notification:new', rtPayload);
          }
        }

        const recipientEmail = carrierRow.companyEmail || carrierUsers.find(u => u.email)?.email || null;
        if (recipientEmail) {
          const { deliverMail } = require('../../utils/mailer');
          const issuedTimeVi = now.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
          const html = `<!doctype html><html><body style="font-family:Segoe UI,Arial,sans-serif;background:#f8fafc;padding:24px;color:#0f172a;">
            <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
              <tr><td style="background:#0f172a;color:#ffffff;padding:18px 24px;">
                <div style="font-size:12px;letter-spacing:1px;color:#fb923c;font-weight:700;">CẢNG QUỐC TẾ TIÊN SA - NEXUSPORT</div>
                <div style="font-size:20px;font-weight:800;margin-top:4px;">PHIẾU GIAO NHẬN CONTAINER ĐIỆN TỬ (e-EIR)</div>
              </td></tr>
              <tr><td style="padding:20px 24px;font-size:14px;line-height:1.6;">
                <p style="margin:0 0 12px;">Kính gửi <strong>${carrierRow.companyName || 'Quý Công ty vận tải'}</strong>,</p>
                <p style="margin:0 0 16px;">Hệ thống NexusPort vừa phát hành phiếu giao nhận container điện tử (e-EIR) với thông tin sau:</p>
                <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
                  <tr><td style="color:#64748b;width:40%;">Số phiếu e-EIR</td><td><strong>${referenceNo}</strong></td></tr>
                  <tr><td style="color:#64748b;">Số container</td><td><strong>${yardReq.container_id}</strong> (${yardReq.container_type || '40FT'})</td></tr>
                  <tr><td style="color:#64748b;">Mã Booking</td><td>${carrierRow.bookingCode || yardReq.booking_code || '—'}</td></tr>
                  <tr><td style="color:#64748b;">Biển số xe / Tài xế</td><td>${finalTruck} · ${finalDriver}</td></tr>
                  <tr><td style="color:#64748b;">Số chì (Seal)</td><td>${finalSeal}</td></tr>
                  <tr><td style="color:#64748b;">Vị trí bãi</td><td>${yardReq.yard_slot || '—'}</td></tr>
                  <tr><td style="color:#64748b;">Tình trạng vỏ</td><td><strong>${finalCondition}</strong></td></tr>
                  <tr><td style="color:#64748b;">Thời điểm phát hành</td><td>${issuedTimeVi}</td></tr>
                </table>
                <p style="margin:16px 0 0;font-size:12px;color:#64748b;">Bạn có thể xem và tải bản in đầy đủ trực tiếp trong mục <strong>Thông báo / Quản lý Booking</strong> trên cổng NexusPort.</p>
              </td></tr>
            </table>
          </body></html>`;
          deliverMail({
            to: recipientEmail,
            subject: `[NexusPort] Phiếu e-EIR ${referenceNo} - Container ${yardReq.container_id}`,
            text: notifMessage,
            html,
          }).catch(mailErr => console.warn('[EIR Issue] Không gửi được email e-EIR:', mailErr.message));
        }

        sentToCarrier = {
          sent: true,
          companyId: carrierRow.id,
          companyName: carrierRow.companyName,
          email: recipientEmail,
        };
      }
    } catch (notifyErr) {
      console.warn('[EIR Issue] Không gửi được thông báo e-EIR về Công ty vận tải:', notifyErr.message);
    }

    // 6. Phát sự kiện Realtime thông báo cho Cổng và Driver
    const formatted = {
      id: yardReq.id,
      containerId: yardReq.container_id,
      truckPlate: finalTruck,
      driverName: finalDriver,
      sealNumber: finalSeal,
      condition: finalCondition,
      hasDamage: Boolean(hasDamage),
      damageDetails,
      damagePhotos,
      yardSlot: yardReq.yard_slot,
      slotStatus: yardReq.slot_status,
      eirReferenceNo: referenceNo,
      issuedAt: now.toISOString(),
      gateName: yardReq.gate_name,
      status: 'SẴN SÀNG XUẤT',
      statusCode: 'READY_FOR_GATE_OUT',
    };

    emitContainerReadyForGateOut(formatted);
    emitYardFlowStepUpdated(formatted);

    return {
      success: true,
      damageCharge,
      sentToCarrier,
      message: damageCharge
        ? `Đã phát hành e-EIR ${referenceNo}, gửi về Công ty vận tải và tự động tính phí hư hỏng (${Number(damageCharge.amount).toLocaleString('vi-VN')} đ) thanh toán trước khi xuất cổng.`
        : `Đã đối soát thực địa, phát hành thành công phiếu giao nhận e-EIR: ${referenceNo}${sentToCarrier?.companyName ? ` và gửi về ${sentToCarrier.companyName}` : ''}. Chờ hoàn tất giao nhận tại bãi và kiểm soát cổng ra.`,
      eir: {
        id: persisted.receipt.id,
        referenceNo,
        title: 'PHIẾU GIAO NHẬN CONTAINER ĐIỆN TỬ (e-EIR) - HƯỚNG RA',
        activity: 'out',
        activityLabel: 'Kiểm tra giao nhận tại bãi — chờ Gate Out thực tế',
        eirStatus: 'ISSUED',
        containerId: yardReq.container_id,
        containerType: yardReq.container_type,
        cargoType: yardReq.cargo_type,
        grossWeightKg: rawPayload.grossWeightKg,
        blNumber: rawPayload.blNumber,
        passageConfirmed: false,
        checkOutAt: null,
        truckPlate: finalTruck,
        driverName: finalDriver,
        driverPhone: yardReq.driver_phone || null,
        eDoNo: deliveryOrder?.do_number || null,
        eDoValidUntil: deliveryOrder?.valid_until || null,
        jobType: rawPayload.jobType,
        sealNumber: finalSeal,
        condition: finalCondition,
        hasDamage: Boolean(hasDamage),
        damageDetails,
        damagePhotos,
        yardSlot: yardReq.yard_slot,
        terminalName: 'CẢNG QUỐC TẾ TIÊN SA - ĐÀ NẴNG',
        terminalSignatory: termSign,
        driverSignatory: drivSign,
        emptyReturnDepot: finalDepot,
        detentionFreeDays: 3,
        issuedAt: now.toISOString(),
        qrData: rawPayload.qrData,
        immutableNotice: rawPayload.immutableRule,
      },
      yardRequest: yardReq.toJSON(),
    };
  }

  /**
   * 3. Xe ra cổng ra: Kiểm tra lần cuối container trên xe với lệnh, ghi nhận giờ ra cổng.
   * Kết thúc tính lưu bãi, phát ContainerGatedOut, container chuyển Đã ra cổng, lệnh Hoàn thành.
   * Ngoại lệ: Bị giữ phút chót (đã nâng nhưng nhận được EDoHeld) -> Hạ container lại đúng vị trí, hủy giao, thông báo.
   */
  async confirmGateOutExit({
    yardRequestId,
    containerId,
    eirReferenceNo,
    gateId,
    gateName = 'Cổng Ra 01',
    notes = '',
    simulateHeld = false,
    userId,
  }) {
    // 1. Tìm yêu cầu bãi
    let yardReq = null;
    if (yardRequestId) {
      yardReq = await YardGateOutRequest.findByPk(yardRequestId);
    }
    if (!yardReq && containerId) {
      yardReq = await YardGateOutRequest.findOne({
        where: { container_id: containerId.toUpperCase().trim() },
        order: [['created_at', 'DESC']],
      });
    }

    if (!yardReq) {
      const err = new Error('Không tìm thấy thông tin container để hoàn tất thủ tục xuất cổng.');
      err.statusCode = 404;
      throw err;
    }

    await assertDriverHandedOver(yardReq.container_id, yardReq.booking_code);

    // 2. NGOẠI LỆ PHÚT CHÓT: Bị giữ phút chót (nhận được EDoHeld hoặc EDoCancelled)
    // Hạ container lại đúng vị trí, hủy giao, thông báo
    const targetCont = yardReq.container_id;

    // Phí hư hỏng & phí đảo container chiều xuất phải thanh toán đủ mới cho ra cổng
    const unpaidCharges = await require('./yard-shifting-charges').unpaidForContainer(targetCont);
    const pendingDamage = await require('./yard-incidents').pendingDamageApprovals(targetCont);
    if (pendingDamage.length > 0) {
      const err = new Error(`Container ${targetCont} có báo cáo hư hỏng (${pendingDamage.map((p) => p.code).join(', ')}) đang chờ Dispatcher duyệt phí. Chưa cho ra cổng.`);
      err.statusCode = 409;
      err.code = 'DAMAGE_FEE_PENDING_APPROVAL';
      throw err;
    }
    if (unpaidCharges.damageCount > 0) {
      const err = new Error(`Container ${targetCont} còn ${unpaidCharges.damageCount} khoản phí hư hỏng container chưa thanh toán (${unpaidCharges.damageAmount.toLocaleString('vi-VN')} đ). Công ty vận tải cần thanh toán xong mới được cho xuất cổng.`);
      err.statusCode = 409;
      err.code = 'DAMAGE_FEE_UNPAID';
      throw err;
    }
    if (unpaidCharges.storageCount > 0) {
      const err = new Error(`Container ${targetCont} còn phí lưu bãi do rớt tàu chưa thanh toán (${unpaidCharges.storageAmount.toLocaleString('vi-VN')} đ). Chưa cho ra cổng.`);
      err.statusCode = 409;
      err.code = 'ROLLOVER_STORAGE_FEE_UNPAID';
      throw err;
    }
    if (unpaidCharges.shiftingCount > 0) {
      const err = new Error(`Container ${targetCont} còn ${unpaidCharges.shiftingCount} khoản phí đảo container chưa thanh toán (${unpaidCharges.shiftingAmount.toLocaleString('vi-VN')} đ). Chưa cho ra cổng.`);
      err.statusCode = 409;
      err.code = 'SHIFTING_FEE_UNPAID';
      throw err;
    }

    const isHeld = Boolean(simulateHeld);
    let heldReason = 'Lệnh giao hàng e-D/O bị tạm giữ phút chót (EDoHeld).';

    if (isHeld) {
      // HỦY GIAO & PHỤC HỒI Ô BÃI
      yardReq.status = 'CANCELLED_EDO_HELD';
      yardReq.slot_status = 'Occupied'; // Khôi phục slot
      yardReq.flow_step = 0;
      yardReq.note = `[CẢNH BÁO KHẨN CẤP] Nhận được tín hiệu EDoHeld phút chót từ Hãng tàu/Hải quan: ${heldReason}. Đã dừng xe, điều phối cẩu RTG hạ container trở lại vị trí ô bãi ${yardReq.yard_slot} an toàn. Hủy giao hàng!`;
      await yardReq.save();

      return {
        success: false,
        cancelled: true,
        status: 'CANCELLED_EDO_HELD',
        message: 'BỊ GIỮ PHÚT CHÓT: Nhận được tín hiệu EDoHeld từ Hãng tàu / Hải quan!',
        actionTaken: `Đã dừng lệnh xuất cổng, hạ container ${yardReq.container_id} trở lại vị trí ô bãi ${yardReq.yard_slot}, khôi phục trạng thái Occupied và phát thông báo khẩn tới Chủ hàng.`,
        reason: heldReason,
        yardRequest: yardReq.toJSON(),
      };
    }

    return require('./prepare-yard-exit').prepareYardExit(yardReq, {
      gateId, gateName, userId, eirReferenceNo,
    }, {
      sequelize, syncReadyForGateOut, releaseYardSlotForGatedOutContainer,
      verifyEdo: (number, options) => shippingLineService.verifyEdoForGateOut(number, options),
      emitYardFlowStepUpdated,
    });
  }

  /**
   * 4. Xử lý các tình huống ngoại lệ đặc thù:
   * - CONTAINER_MISMATCH: Số container trên xe khác lệnh -> Dừng, hạ lại, ghi biên bản
   * - SEAL_MISMATCH: Số chì khác dữ liệu -> Dừng, ghi nhận, đưa vào ngoại lệ, báo hãng tàu
   * - EDO_HELD: Bị giữ phút chót -> Hạ container lại đúng vị trí, hủy giao, thông báo
   * - DAMAGE_FOUND: Phát hiện hỏng vỏ khi nâng -> Ghi vào EIR, chụp ảnh, hai bên xác nhận
   */
  async handleException({
    type,
    yardRequestId,
    containerId,
    reason,
    note,
    evidencePhotos = [],
    userId,
  }) {
    let yardReq = null;
    if (yardRequestId) {
      yardReq = await YardGateOutRequest.findByPk(yardRequestId);
    }
    if (!yardReq && containerId) {
      yardReq = await YardGateOutRequest.findOne({
        where: { container_id: containerId.toUpperCase().trim() },
        order: [['created_at', 'DESC']],
      });
    }

    if (!yardReq) {
      const err = new Error('Không tìm thấy yêu cầu bãi tương ứng để ghi nhận ngoại lệ.');
      err.statusCode = 404;
      throw err;
    }

    const now = new Date();
    let actionTaken = '';

    switch (type) {
      case 'CONTAINER_MISMATCH':
        // Số container trên xe khác lệnh -> Dừng, hạ lại, ghi biên bản
        yardReq.flow_step = 2; // Cẩu đưa về vị trí
        yardReq.status = 'IN_PROGRESS';
        yardReq.verified_container_id = false;
        yardReq.note = `[NGOẠI LỆ SAI CONTAINER] Dừng tác nghiệp! Số container trên xe (${containerId}) khác với lệnh đăng ký (${yardReq.container_id}). Đã chỉ đạo cẩu RTG hạ container trở lại ô bãi và lập biên bản sai lệch.`;
        actionTaken = 'Đã dừng nâng cont, hạ container an toàn lại ô bãi và lập biên bản hiện trường.';
        break;

      case 'SEAL_MISMATCH':
        // Số chì khác dữ liệu -> Dừng, ghi nhận, đưa vào ngoại lệ, báo hãng tàu
        yardReq.verified_seal = false;
        yardReq.note = `[NGOẠI LỆ SAI SỐ CHÌ] Số chì thực tế không khớp với dữ liệu hãng tàu. Đã ghi nhận vào danh sách ngoại lệ và gửi điện tín thông báo cho Hãng tàu ${yardReq.carrier_name}.`;
        actionTaken = `Đã dừng giao hàng, ghi nhận ngoại lệ số chì và phát thông báo điện tử tới Hãng tàu ${yardReq.carrier_name}.`;
        break;

      case 'EDO_HELD':
        // Bị giữ phút chót (đã nâng nhưng nhận được EDoHeld) -> Hạ container lại đúng vị trí, hủy giao, thông báo
        yardReq.status = 'CANCELLED_EDO_HELD';
        yardReq.slot_status = 'Occupied';
        yardReq.flow_step = 0;
        yardReq.note = `[EDO HELD PHÚT CHÓT] Lệnh e-DO bị cơ quan Hải quan / Hãng tàu ra lệnh giữ (EDoHeld). Đã hạ container lại đúng vị trí ô bãi ${yardReq.yard_slot}, hủy lệnh giao và thông báo cho Chủ hàng.`;
        actionTaken = `Đã hạ container về vị trí ${yardReq.yard_slot}, hủy lệnh giao xuất cổng và gửi thông báo khẩn cho Chủ hàng.`;
        break;

      default:
        yardReq.note = `[GHI NHẬN NGOẠI LỆ] ${reason || note || 'Sự cố thực địa'}`;
        actionTaken = 'Đã ghi nhận ngoại lệ vào hệ thống điều hành bãi.';
        break;
    }

    await yardReq.save();

    return {
      success: true,
      exceptionType: type,
      containerId: yardReq.container_id,
      actionTaken,
      note: yardReq.note,
      updatedRequest: yardReq.toJSON(),
    };
  }
}

const service = new GateOutDeliveryService();
service.syncReadyForGateOut = syncReadyForGateOut;
service.syncCoreGateOut = syncReadyForGateOut;
service.releaseYardSlotForGatedOutContainer = releaseYardSlotForGatedOutContainer;
module.exports = service;
