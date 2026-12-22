BEGIN;

-- Cont rớt tàu - chủ hàng "Lấy hàng về":
--  * Không cần hãng tàu xác nhận: hệ thống duyệt ngay khi công ty vận tải chọn (hãng tàu chỉ nhận thông báo).
--  * Mở một lệnh lấy cont cho chính container đó. Công ty vận tải đặt lịch, gán xe và tài xế; căn cứ giao container
--    là quyết định đã duyệt (thay cho e-D/O của hàng nhập).
--  * Phí lưu bãi (khi lỗi phía chủ hàng) tính đến lúc xe thực sự ra cổng: lúc duyệt tính đến thời điểm duyệt,
--    khi xe đến lấy hệ thống tính bù phần ngày phát sinh thêm; còn khoản chưa trả thì không cho ra cổng.
--  * Hạn lấy cont mặc định 3 ngày sau khi duyệt; quá hạn thì báo Dispatcher (một lần).

CREATE TABLE IF NOT EXISTS export_takeback_pickups (
 request_id uuid PRIMARY KEY REFERENCES export_rollover_requests(id),
 outcome_id uuid NOT NULL REFERENCES terminal_departure_outcomes(id),
 container_id uuid NOT NULL REFERENCES containers(id),
 container_no text NOT NULL,
 visit_id uuid NOT NULL REFERENCES container_visits(id),
 declaration_id uuid,
 carrier_id uuid NOT NULL REFERENCES carriers(id),
 payer text NOT NULL CHECK (payer IN ('CARRIER','LINE')),
 fee_start_at timestamptz NOT NULL,
 rate_per_day numeric(14,0) NOT NULL CHECK (rate_per_day >= 0),
 charged_days integer NOT NULL DEFAULT 0 CHECK (charged_days >= 0),
 pickup_deadline timestamptz NOT NULL,
 gate_booking_id uuid REFERENCES bookings(id),
 overdue_notified_at timestamptz,
 completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_takeback_open_container ON export_takeback_pickups(container_id) WHERE completed_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_takeback_gate_booking ON export_takeback_pickups(gate_booking_id);

-- Thông báo cho toàn bộ Dispatcher đang hoạt động.
CREATE OR REPLACE FUNCTION notify_takeback_dispatchers(p_title text, p_message text, p_outcome uuid, p_dedup text)
RETURNS void LANGUAGE sql AS $$
 INSERT INTO cargo_notifications (recipient_user_id, recipient_role, event_type, direction, priority, title, message, data,
                                  action_type, action_label, action_url, document_type, document_id, dedup_key, created_at)
 SELECT u.id, 'dispatcher', 'ExportRollover', 'export', 'urgent', p_title, p_message, jsonb_build_object('outcomeId', p_outcome),
        'view', 'Xem cont rớt tàu', '/departure-outcomes/' || p_outcome, 'departure_outcome', p_outcome::text,
        p_dedup || ':' || u.id, now()
   FROM users u WHERE u.role = 'Dispatcher' AND u.is_active
 ON CONFLICT DO NOTHING
$$;

-- Tính phí lưu bãi lấy hàng về đến p_until; chỉ ghi khoản bù cho số ngày chưa tính. Trả về số tiền vừa phát sinh.
CREATE OR REPLACE FUNCTION export_takeback_charge(p_request uuid, p_until timestamptz)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE t record; r record; total integer; extra integer; fee numeric; v_code text; gb record;
BEGIN
 SELECT * INTO t FROM export_takeback_pickups WHERE request_id = p_request FOR UPDATE;
 IF NOT FOUND OR t.payer <> 'CARRIER' OR t.completed_at IS NOT NULL THEN RETURN 0; END IF;
 SELECT * INTO r FROM export_rollover_requests WHERE id = p_request;
 total := CASE WHEN p_until > t.fee_start_at THEN ceil(extract(epoch FROM (p_until - t.fee_start_at)) / 86400.0)::integer ELSE 0 END;
 extra := total - t.charged_days;
 IF extra <= 0 THEN RETURN 0; END IF;
 fee := extra * t.rate_per_day;
 IF fee <= 0 THEN UPDATE export_takeback_pickups SET charged_days = total WHERE request_id = p_request; RETURN 0; END IF;
 v_code := 'LB-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(p_request::text || ':' || total), 1, 4));
 SELECT b.id, b.booking_code INTO gb FROM bookings b WHERE b.id = t.gate_booking_id;
 INSERT INTO yard_shifting_charges (code, source_key, container_no, booking_id, booking_code, carrier_id, moves, amount, reason)
 VALUES (v_code, 'ROLLOVER:' || p_request || CASE WHEN t.charged_days > 0 THEN ':' || total ELSE '' END, t.container_no, gb.id,
   COALESCE(gb.booking_code, 'LAY-HANG-VE'), t.carrier_id, 1, fee,
   CASE WHEN t.charged_days > 0 THEN 'Phí lưu bãi bổ sung khi lấy hàng về ' ELSE 'Phí lưu bãi do rớt tàu, lấy hàng về ' END
   || extra || ' ngày (' || to_char((t.fee_start_at + make_interval(days => t.charged_days)) AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM')
   || ' → ' || to_char(p_until AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DD/MM') || ', '
   || array_to_string(ARRAY(SELECT jsonb_array_elements_text(r.payer_causes)), ', ') || ')');
 UPDATE export_takeback_pickups SET charged_days = total WHERE request_id = p_request;
 UPDATE export_rollover_requests SET storage_days = total, storage_fee_vnd = total * t.rate_per_day, storage_charge_code = v_code WHERE id = p_request;
 RETURN fee;
END $$;

-- Gọi khi xe đến lấy (kiểm tra ra cổng / phát hành EIR): tính bù phí đến hiện tại cho lệnh lấy hàng về đang mở.
CREATE OR REPLACE FUNCTION export_takeback_topup(p_container_no text)
RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE t record; total numeric := 0;
BEGIN
 FOR t IN SELECT request_id FROM export_takeback_pickups
           WHERE upper(container_no) = upper(btrim(p_container_no)) AND completed_at IS NULL LOOP
   total := total + export_takeback_charge(t.request_id, now());
 END LOOP;
 RETURN total;
END $$;

-- Chủ hàng chọn lấy hàng về: duyệt ngay, mở lệnh lấy cont, tính phí đến thời điểm duyệt.
CREATE OR REPLACE FUNCTION take_back_export_rollover(p_outcome uuid, p_actor uuid, p_note text,
                                                    p_rate20 numeric, p_rate40 numeric, p_free_days integer, p_pickup_days integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE o record; src record; visit uuid; payer jsonb; req uuid; start_at timestamptz; rate numeric; fee numeric; deadline timestamptz;
BEGIN
 SELECT o2.*, b.line_user_id, b.shipping_line_id INTO o
   FROM terminal_departure_outcomes o2 JOIN export_bookings b ON b.id = o2.export_booking_id WHERE o2.id = p_outcome FOR UPDATE OF o2;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy container rớt tàu.' USING ERRCODE = 'P0001'; END IF;
 IF NOT EXISTS (SELECT 1 FROM users u JOIN carrier_users cu ON cu.user_id = u.id
                 WHERE u.id = p_actor AND u.is_active AND u.role IN ('Transport Company','Carrier Staff','Carrier') AND cu.carrier_id = o.carrier_id) THEN
   RAISE EXCEPTION 'Chỉ công ty vận tải (chủ hàng) của container này được chọn hướng xử lý.' USING ERRCODE = 'P0001';
 END IF;
 IF o.outcome <> 'RETAINED_AT_PORT' THEN
   RAISE EXCEPTION 'Container chưa vào cảng khi tàu rời; không có hàng để lấy về.' USING ERRCODE = 'P0001';
 END IF;
 IF EXISTS (SELECT 1 FROM export_rollover_requests r WHERE r.outcome_id = p_outcome AND r.status IN ('PENDING_LINE','APPROVED')) THEN
   RAISE EXCEPTION 'Container đã có yêu cầu xử lý đang chờ hoặc đã được duyệt.' USING ERRCODE = 'P0001';
 END IF;
 IF NOT export_rollover_in_yard(o.container_id, o.visit_ids) THEN
   RAISE EXCEPTION 'Container không còn nằm trong bãi theo lượt tiếp nhận của chuyến cũ.' USING ERRCODE = 'P0001';
 END IF;
 SELECT v.id INTO visit FROM container_visits v
  WHERE v.id = ANY(o.visit_ids) AND v.container_id = o.container_id AND v.visit_status = 'active' ORDER BY v.started_at DESC LIMIT 1;
 SELECT * INTO src FROM export_booking_containers WHERE id = o.export_container_id;
 payer := export_rollover_payer(o.export_container_id);
 start_at := greatest(o.recorded_at, COALESCE(src.gate_in_at, o.recorded_at) + make_interval(days => COALESCE(p_free_days, 0)));
 rate := CASE WHEN left(COALESCE(src.type_code,''), 1) = '2' THEN p_rate20 ELSE p_rate40 END;
 deadline := now() + make_interval(days => greatest(COALESCE(p_pickup_days, 3), 1));

 INSERT INTO export_rollover_requests (outcome_id, export_container_id, container_id, container_no, from_voyage_id, carrier_id,
        decision, to_voyage_id, payer, payer_causes, note, requested_by, status, decided_by, decided_at, decision_note,
        storage_days, storage_fee_vnd)
 VALUES (p_outcome, o.export_container_id, o.container_id, o.container_no, o.voyage_id, o.carrier_id,
        'TAKE_BACK', NULL, payer->>'payer', payer->'causes', NULLIF(btrim(p_note),''), p_actor, 'APPROVED', p_actor, now(),
        'Tự duyệt: chủ hàng lấy hàng về', 0, 0)
 RETURNING id INTO req;
 INSERT INTO export_takeback_pickups (request_id, outcome_id, container_id, container_no, visit_id, declaration_id, carrier_id,
        payer, fee_start_at, rate_per_day, pickup_deadline)
 VALUES (req, p_outcome, o.container_id, o.container_no, visit, src.declaration_id, o.carrier_id,
        payer->>'payer', start_at, COALESCE(rate, 0), deadline);
 fee := export_takeback_charge(req, now());

 PERFORM notify_rollover(o.carrier_id, o.line_user_id, o.shipping_line_id,
   'Đã mở lệnh lấy hàng về cho container ' || o.container_no,
   'Chủ hàng lấy container về, không xếp chuyến khác. Hạn lấy container: '
   || to_char(deadline AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || '. Công ty vận tải đặt lịch, gán xe và tài xế.'
   || CASE WHEN payer->>'payer' = 'CARRIER' THEN ' Phí lưu bãi tính đến lúc xe ra cổng, thanh toán trước khi xuất cổng.' ELSE '' END,
   jsonb_build_object('outcomeId', p_outcome, 'requestId', req, 'containerNo', o.container_no), 'rollover-takeback:' || req, true, true);
 RETURN jsonb_build_object('status', 'APPROVED', 'requestId', req, 'pickupDeadline', deadline, 'storageFee', fee);
END $$;

-- Công ty vận tải đặt lịch lấy cont: gán xe, tài xế, khung giờ. Đổi lịch được khi xe chưa vào cổng.
CREATE OR REPLACE FUNCTION schedule_export_takeback(p_request uuid, p_actor uuid, p_driver uuid, p_truck uuid,
                                                   p_start timestamptz, p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE t record; r record; d record; tr record; old record; nb uuid; v_code text; pos text;
BEGIN
 SELECT * INTO t FROM export_takeback_pickups WHERE request_id = p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lệnh lấy hàng về.' USING ERRCODE = 'P0001'; END IF;
 SELECT * INTO r FROM export_rollover_requests WHERE id = p_request;
 IF r.status <> 'APPROVED' OR r.decision <> 'TAKE_BACK' THEN RAISE EXCEPTION 'Lệnh lấy hàng về không còn hiệu lực.' USING ERRCODE = 'P0001'; END IF;
 IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'Container đã được lấy ra khỏi cảng.' USING ERRCODE = 'P0001'; END IF;
 IF NOT EXISTS (SELECT 1 FROM users u JOIN carrier_users cu ON cu.user_id = u.id
                 WHERE u.id = p_actor AND u.is_active AND u.role IN ('Transport Company','Carrier Staff','Carrier') AND cu.carrier_id = t.carrier_id) THEN
   RAISE EXCEPTION 'Chỉ công ty vận tải của container này được đặt lịch lấy hàng.' USING ERRCODE = 'P0001';
 END IF;
 IF NOT export_rollover_in_yard(t.container_id, ARRAY[t.visit_id]) THEN
   RAISE EXCEPTION 'Container không còn nằm trong bãi theo lượt lưu bãi hiện tại.' USING ERRCODE = 'P0001';
 END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN RAISE EXCEPTION 'Khung giờ lấy hàng không hợp lệ.' USING ERRCODE = 'P0001'; END IF;
 IF p_end <= now() THEN RAISE EXCEPTION 'Khung giờ lấy hàng đã qua.' USING ERRCODE = 'P0001'; END IF;
 IF p_end - p_start > interval '12 hours' THEN RAISE EXCEPTION 'Khung giờ lấy hàng tối đa 12 giờ.' USING ERRCODE = 'P0001'; END IF;
 -- Lịch lấy phải sau khung giờ hạ hàng của chính lượt bãi này (quy tắc chung của lịch vào/ra bãi).
 IF p_start < COALESCE((SELECT max(x.appointment_end) FROM booking_containers bc JOIN bookings x ON x.id = bc.booking_id
      WHERE bc.container_visit_id = t.visit_id AND x.booking_type::text = 'dropoff' AND x.status::text NOT IN ('canceled','rejected','expired')), '-infinity') THEN
   RAISE EXCEPTION 'Giờ lấy hàng phải sau khung giờ hạ hàng của container (%).',
     to_char((SELECT max(x.appointment_end) FROM booking_containers bc JOIN bookings x ON x.id = bc.booking_id
      WHERE bc.container_visit_id = t.visit_id AND x.booking_type::text = 'dropoff' AND x.status::text NOT IN ('canceled','rejected','expired'))
      AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') USING ERRCODE = 'P0001';
 END IF;
 SELECT * INTO d FROM drivers WHERE id = p_driver AND carrier_id = t.carrier_id;
 IF NOT FOUND OR d.status::text <> 'active' THEN RAISE EXCEPTION 'Tài xế không thuộc công ty hoặc không còn hoạt động.' USING ERRCODE = 'P0001'; END IF;
 SELECT * INTO tr FROM trucks WHERE id = p_truck AND carrier_id = t.carrier_id;
 IF NOT FOUND OR tr.status::text <> 'active' THEN RAISE EXCEPTION 'Xe không thuộc công ty hoặc không còn hoạt động.' USING ERRCODE = 'P0001'; END IF;

 IF t.gate_booking_id IS NOT NULL THEN
   SELECT * INTO old FROM bookings WHERE id = t.gate_booking_id FOR UPDATE;
   IF EXISTS (SELECT 1 FROM gate_transactions g WHERE g.booking_id = old.id AND g.gate_type = 'gate_in' AND g.status = 'completed') THEN
     RAISE EXCEPTION 'Xe đã vào cổng theo lịch hiện tại; không đổi lịch được.' USING ERRCODE = 'P0001';
   END IF;
   UPDATE bookings SET status = 'canceled', trip_status = 'Cancelled', canceled_at = now(), updated_at = now() WHERE id = old.id
     AND status::text NOT IN ('canceled','rejected','expired','completed');
 END IF;

 SELECT concat_ws('.', bl.code, lpad(s.bay::text,2,'0'), lpad(s.row_no::text,2,'0'), s.tier) INTO pos
   FROM container_positions p JOIN yard_slots s ON s.id = p.slot_id JOIN yard_blocks bl ON bl.id = s.block_id
  WHERE p.container_id = t.container_id AND p.is_current AND p.removed_at IS NULL LIMIT 1;
 nb := gen_random_uuid();
 v_code := 'BK-TB-' || upper(substr(md5(nb::text), 1, 6));
 INSERT INTO bookings (id, carrier_id, driver_id, truck_id, vehicle_id, vehicle_plate, driver_name, booking_code, booking_type, status,
        appointment_start, appointment_end, approved_at, created_by, created_at, updated_at, valid_from, valid_to, gate_type, description, trip_status)
 VALUES (nb, t.carrier_id, d.id, tr.id, tr.id, tr.plate_number, d.full_name, v_code, 'pickup', 'approved',
        p_start, p_end, now(), p_actor, now(), now(), p_start, p_end, 'GateOut', pos, 'Scheduled');
 INSERT INTO booking_containers (booking_id, container_id, declaration_id, container_visit_id)
 VALUES (nb, t.container_id, t.declaration_id, t.visit_id);
 UPDATE export_takeback_pickups SET gate_booking_id = nb WHERE request_id = p_request;
 UPDATE yard_shifting_charges SET booking_id = nb, booking_code = v_code
  WHERE source_key LIKE 'ROLLOVER:' || p_request || '%' AND status = 'UNPAID';
 PERFORM notify_takeback_dispatchers('Lịch lấy hàng về: container ' || t.container_no,
   'Xe ' || tr.plate_number || ' (tài xế ' || d.full_name || ') lấy container rớt tàu ' || t.container_no || ' khung giờ '
   || to_char(p_start AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || ' – ' || to_char(p_end AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')
   || '. Căn cứ giao: lệnh lấy hàng về đã duyệt (không dùng e-D/O).', t.outcome_id, 'takeback-schedule:' || nb);
 RETURN jsonb_build_object('gateBookingId', nb, 'bookingCode', v_code, 'appointmentStart', p_start, 'appointmentEnd', p_end);
END $$;

-- Lệnh lấy hàng về quá hạn mà container chưa ra cổng: báo Dispatcher và chủ hàng một lần.
CREATE OR REPLACE FUNCTION notify_overdue_export_takebacks()
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE t record; n integer := 0;
BEGIN
 FOR t IN SELECT * FROM export_takeback_pickups
           WHERE completed_at IS NULL AND overdue_notified_at IS NULL AND pickup_deadline < now() FOR UPDATE SKIP LOCKED LOOP
   PERFORM notify_takeback_dispatchers('Quá hạn lấy hàng về: container ' || t.container_no,
     'Container rớt tàu ' || t.container_no || ' đã quá hạn lấy về ('
     || to_char(t.pickup_deadline AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || ') nhưng chưa ra cổng. Liên hệ chủ hàng để xử lý.',
     t.outcome_id, 'takeback-overdue:' || t.request_id);
   PERFORM notify_rollover(t.carrier_id, NULL, NULL, 'Quá hạn lấy container ' || t.container_no,
     'Đã quá hạn lấy container về (' || to_char(t.pickup_deadline AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY')
     || '). Phí lưu bãi tiếp tục phát sinh đến khi xe ra cổng; vui lòng đặt lịch lấy container.',
     jsonb_build_object('outcomeId', t.outcome_id, 'requestId', t.request_id), 'takeback-overdue:' || t.request_id, true, false);
   UPDATE export_takeback_pickups SET overdue_notified_at = now() WHERE request_id = t.request_id;
   n := n + 1;
 END LOOP;
 RETURN n;
END $$;

-- Xe lấy hàng về qua cổng ra: đóng lệnh lấy hàng về.
CREATE OR REPLACE FUNCTION complete_export_takeback_on_gate_out() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.gate_type::text <> 'gate_out' OR NEW.status::text <> 'completed' OR NEW.booking_id IS NULL THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN RETURN NEW; END IF;
 UPDATE export_takeback_pickups SET completed_at = COALESCE(NEW.completed_at, NEW.checked_at, now())
  WHERE gate_booking_id = NEW.booking_id AND completed_at IS NULL;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_complete_export_takeback ON gate_transactions;
CREATE TRIGGER trg_complete_export_takeback AFTER INSERT OR UPDATE OF status ON gate_transactions
 FOR EACH ROW EXECUTE FUNCTION complete_export_takeback_on_gate_out();

-- Không còn đường hãng tàu xác nhận cho "Lấy hàng về": request_export_rollover chỉ nhận đi chuyến sau.
CREATE OR REPLACE FUNCTION request_export_rollover(p_outcome uuid, p_decision text, p_to_voyage uuid, p_actor uuid, p_note text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE o record; payer jsonb; why text; req uuid;
BEGIN
 IF p_decision = 'TAKE_BACK' THEN
   RAISE EXCEPTION 'Lấy hàng về được duyệt tự động, không gửi hãng tàu xác nhận.' USING ERRCODE = 'P0001';
 END IF;
 SELECT o2.*, b.line_user_id, b.shipping_line_id, b.port_of_discharge INTO o
   FROM terminal_departure_outcomes o2 JOIN export_bookings b ON b.id = o2.export_booking_id WHERE o2.id = p_outcome FOR UPDATE OF o2;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy container rớt tàu.' USING ERRCODE = 'P0001'; END IF;
 IF NOT EXISTS (SELECT 1 FROM users u JOIN carrier_users cu ON cu.user_id = u.id
                 WHERE u.id = p_actor AND u.is_active AND u.role IN ('Transport Company','Carrier Staff','Carrier') AND cu.carrier_id = o.carrier_id) THEN
   RAISE EXCEPTION 'Chỉ công ty vận tải (chủ hàng) của container này được chọn hướng xử lý.' USING ERRCODE = 'P0001';
 END IF;
 IF o.outcome <> 'RETAINED_AT_PORT' THEN
   RAISE EXCEPTION 'Container chưa vào cảng khi tàu rời; cần đăng ký chuyến mới như bình thường, không chuyển chuyến.' USING ERRCODE = 'P0001';
 END IF;
 IF p_decision <> 'NEXT_VOYAGE' THEN RAISE EXCEPTION 'Hướng xử lý không hợp lệ.' USING ERRCODE = 'P0001'; END IF;
 IF EXISTS (SELECT 1 FROM export_rollover_requests r WHERE r.outcome_id = p_outcome AND r.status IN ('PENDING_LINE','APPROVED')) THEN
   RAISE EXCEPTION 'Container đã có yêu cầu xử lý đang chờ hoặc đã được duyệt.' USING ERRCODE = 'P0001';
 END IF;
 IF NOT export_rollover_in_yard(o.container_id, o.visit_ids) THEN
   RAISE EXCEPTION 'Container không còn nằm trong bãi theo lượt tiếp nhận của chuyến cũ.' USING ERRCODE = 'P0001';
 END IF;
 IF p_to_voyage IS NULL THEN RAISE EXCEPTION 'Chọn chuyến tàu thay thế.' USING ERRCODE = 'P0001'; END IF;
 why := export_rollover_voyage_ok(o.voyage_id, p_to_voyage, o.port_of_discharge);
 IF why IS NOT NULL THEN RAISE EXCEPTION '%', why USING ERRCODE = 'P0001'; END IF;
 payer := export_rollover_payer(o.export_container_id);
 INSERT INTO export_rollover_requests (outcome_id, export_container_id, container_id, container_no, from_voyage_id, carrier_id,
        decision, to_voyage_id, payer, payer_causes, note, requested_by)
 VALUES (p_outcome, o.export_container_id, o.container_id, o.container_no, o.voyage_id, o.carrier_id,
        'NEXT_VOYAGE', p_to_voyage, payer->>'payer', payer->'causes', NULLIF(btrim(p_note),''), p_actor)
 RETURNING id INTO req;
 PERFORM notify_rollover(o.carrier_id, o.line_user_id, o.shipping_line_id,
   'Chủ hàng yêu cầu chuyển chuyến cho container ' || o.container_no,
   'Chuyến đề nghị: ' || (SELECT vessel_name || ' / ' || voyage_number FROM export_voyages WHERE id = p_to_voyage) || '. Hãng tàu cần xác nhận còn chỗ.',
   jsonb_build_object('outcomeId', p_outcome, 'requestId', req, 'containerNo', o.container_no), 'rollover-request:' || req, false, true);
 RETURN req;
END $$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_116','Export roll-over take-back: auto-approved, pickup order with fleet, fee to gate-out, 3-day deadline')
ON CONFLICT DO NOTHING;
COMMIT;
