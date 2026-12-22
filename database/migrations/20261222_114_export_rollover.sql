BEGIN;

-- Cont rớt tàu còn tại cảng (terminal_departure_outcomes.outcome = RETAINED_AT_PORT):
--  1. Chủ hàng (Công ty vận tải đại diện) chọn hướng xử lý: đi chuyến sau (NEXT_VOYAGE) hoặc lấy hàng về (TAKE_BACK).
--  2. Hãng tàu xác nhận (còn chỗ) hoặc từ chối kèm lý do.
--  3. Duyệt đi chuyến sau: tạo hồ sơ xuất mới trên chuyến mới (hồ sơ cũ giữ nguyên lịch sử, trigger khóa), container giữ ô bãi,
--     lượt tiếp nhận cổng chuyển sang hồ sơ mới. Phí lưu bãi phát sinh tính cho bên có lỗi (CARRIER) theo nguyên nhân rớt tàu.
-- Mọi kiểm tra nằm trong hàm (kể cả quyền người thao tác) để không thể đi tắt qua API.

CREATE TABLE IF NOT EXISTS export_rollover_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 outcome_id uuid NOT NULL REFERENCES terminal_departure_outcomes(id),
 export_container_id uuid NOT NULL REFERENCES export_booking_containers(id),
 container_id uuid NOT NULL REFERENCES containers(id),
 container_no text NOT NULL,
 from_voyage_id uuid NOT NULL REFERENCES export_voyages(id),
 carrier_id uuid NOT NULL REFERENCES carriers(id),
 decision text NOT NULL CHECK (decision IN ('NEXT_VOYAGE','TAKE_BACK')),
 to_voyage_id uuid REFERENCES export_voyages(id),
 status text NOT NULL DEFAULT 'PENDING_LINE' CHECK (status IN ('PENDING_LINE','APPROVED','REJECTED','CANCELLED')),
 payer text NOT NULL CHECK (payer IN ('CARRIER','LINE')),
 payer_causes jsonb NOT NULL DEFAULT '[]'::jsonb,
 note text,
 requested_by uuid NOT NULL REFERENCES users(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid REFERENCES users(id),
 decided_at timestamptz,
 decision_note text,
 new_export_booking_id uuid REFERENCES export_bookings(id),
 new_export_container_id uuid REFERENCES export_booking_containers(id),
 storage_days integer,
 storage_fee_vnd numeric(14,0),
 storage_charge_code text,
 CHECK ((decision = 'NEXT_VOYAGE') = (to_voyage_id IS NOT NULL))
);
-- Mỗi cont rớt tàu chỉ có một yêu cầu đang chờ / đã duyệt
CREATE UNIQUE INDEX IF NOT EXISTS ux_rollover_open ON export_rollover_requests(outcome_id) WHERE status IN ('PENDING_LINE','APPROVED');
CREATE INDEX IF NOT EXISTS ix_rollover_container ON export_rollover_requests(container_id, requested_at DESC);

-- Bên chịu phí theo nguyên nhân rớt tàu: lỗi phía chủ hàng/vận tải -> CARRIER, còn lại (hãng tàu bỏ chỗ, tàu đổi lịch, cảng) -> LINE.
CREATE OR REPLACE FUNCTION export_rollover_payer(p_export_container uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE e record; causes jsonb := '[]'::jsonb;
BEGIN
 SELECT ec.*, b.port_status, v.cy_cutoff INTO e
   FROM export_booking_containers ec JOIN export_bookings b ON b.id = ec.export_booking_id JOIN export_voyages v ON v.id = b.voyage_id
  WHERE ec.id = p_export_container;
 IF NOT FOUND THEN RETURN jsonb_build_object('payer','LINE','causes',causes); END IF;
 IF NOT e.customs_cleared THEN causes := causes || to_jsonb('Chưa thông quan'::text); END IF;
 IF e.vgm_kg IS NULL OR e.vgm_kg <= 0 OR NULLIF(btrim(e.seal_number),'') IS NULL THEN causes := causes || to_jsonb('Thiếu VGM hoặc số seal'::text); END IF;
 IF e.port_status IS DISTINCT FROM 'Accepted' THEN causes := causes || to_jsonb('Hồ sơ chưa được cảng chấp nhận'::text); END IF;
 IF e.gate_in_at IS NOT NULL AND e.gate_in_at > e.cy_cutoff THEN causes := causes || to_jsonb('Vào cảng sau giờ cắt máng'::text); END IF;
 IF EXISTS (SELECT 1 FROM yard_incident_reports r WHERE upper(r.container_no) = upper(e.container_no)
     AND r.severity IN ('HIGH','CRITICAL') AND (r.details->>'kind' = 'CONTAINER_DAMAGE' OR r.incident_type ILIKE 'Hư hỏng container%')
     AND (e.gate_in_at IS NULL OR r.reported_at >= e.gate_in_at)
     AND (r.status <> 'RESOLVED' OR r.resolved_at > e.departure_recorded_at)) THEN
   causes := causes || to_jsonb('Container hư hỏng bị cảng giữ'::text);
 END IF;
 RETURN jsonb_build_object('payer', CASE WHEN jsonb_array_length(causes) > 0 THEN 'CARRIER' ELSE 'LINE' END, 'causes', causes);
END $$;

-- Container còn trong bãi theo lượt tiếp nhận của chuyến cũ (lượt bãi đang hoạt động, có vị trí hiện tại).
CREATE OR REPLACE FUNCTION export_rollover_in_yard(p_container uuid, p_visits uuid[])
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT 1 FROM container_positions p JOIN container_visits v ON v.id = ANY(p_visits)
   WHERE p.container_id = p_container AND p.is_current AND p.removed_at IS NULL
     AND v.container_id = p_container AND v.visit_status = 'active' AND p.placed_at >= v.started_at)
$$;

-- Chuyến thay thế hợp lệ: cùng hãng tàu, chưa rời cảng, đang nhận hàng (Scheduled), chưa qua cắt máng, cùng cảng dỡ.
CREATE OR REPLACE FUNCTION export_rollover_voyage_ok(p_from_voyage uuid, p_to_voyage uuid, p_pod text)
RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE f record; t record;
BEGIN
 SELECT * INTO f FROM export_voyages WHERE id = p_from_voyage;
 SELECT * INTO t FROM export_voyages WHERE id = p_to_voyage;
 IF t.id IS NULL THEN RETURN 'Chuyến tàu thay thế không tồn tại.'; END IF;
 IF t.id = f.id THEN RETURN 'Không thể chọn lại chính chuyến đã rời cảng.'; END IF;
 IF NOT (t.shipping_line_id IS NOT DISTINCT FROM f.shipping_line_id
         OR t.line_user_id = f.line_user_id
         OR EXISTS (SELECT 1 FROM shipping_line_accounts a1 JOIN shipping_line_accounts a2 ON a2.shipping_line_id = a1.shipping_line_id
                     WHERE a1.user_id = f.line_user_id AND a2.user_id = t.line_user_id)) THEN
   RETURN 'Chuyến thay thế phải cùng hãng tàu với chuyến cũ.';
 END IF;
 IF t.departed_at IS NOT NULL OR t.status <> 'Scheduled' THEN RETURN 'Chuyến thay thế đã đóng nhận hàng hoặc đã rời cảng.'; END IF;
 IF t.cy_cutoff <= now() THEN RETURN 'Chuyến thay thế đã qua giờ cắt máng.'; END IF;
 IF upper(btrim(COALESCE(t.port_of_discharge,''))) <> upper(btrim(COALESCE(NULLIF(p_pod,''), f.port_of_discharge, ''))) THEN
   RETURN 'Chuyến thay thế phải cùng cảng dỡ với hồ sơ xuất (' || COALESCE(NULLIF(p_pod,''), f.port_of_discharge) || ').';
 END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION export_rollover_actor_is_line(p_actor uuid, p_line_user uuid, p_line uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = p_actor AND u.is_active AND u.role = 'Shipping Line'
   AND (u.id = p_line_user
        OR EXISTS (SELECT 1 FROM shipping_line_accounts a WHERE a.user_id = u.id AND a.shipping_line_id = p_line)
        OR EXISTS (SELECT 1 FROM shipping_line_accounts a1 JOIN shipping_line_accounts a2 ON a2.shipping_line_id = a1.shipping_line_id
                    WHERE a1.user_id = u.id AND a2.user_id = p_line_user)))
$$;

CREATE OR REPLACE FUNCTION notify_rollover(p_carrier uuid, p_line_user uuid, p_line uuid, p_title text, p_message text,
                                           p_data jsonb, p_dedup text, p_to_carrier boolean, p_to_line boolean)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF p_to_carrier AND p_carrier IS NOT NULL THEN
   INSERT INTO cargo_notifications (recipient_company_id, recipient_role, event_type, direction, priority, title, message, data,
                                    action_type, action_label, action_url, document_type, document_id, dedup_key, created_at)
   VALUES (p_carrier, 'shipper', 'ExportRollover', 'export', 'urgent', p_title, p_message, p_data,
           'view', 'Xử lý cont rớt tàu', '/departure-outcomes/' || (p_data->>'outcomeId'), 'departure_outcome', p_data->>'outcomeId',
           p_dedup || ':carrier', now()) ON CONFLICT DO NOTHING;
 END IF;
 IF p_to_line THEN
   INSERT INTO cargo_notifications (recipient_user_id, recipient_role, event_type, direction, priority, title, message, data,
                                    action_type, action_label, action_url, document_type, document_id, dedup_key, created_at)
   SELECT x.uid, 'shipping_line', 'ExportRollover', 'export', 'urgent', p_title, p_message, p_data,
          'view', 'Xử lý cont rớt tàu', '/departure-outcomes/' || (p_data->>'outcomeId'), 'departure_outcome', p_data->>'outcomeId',
          p_dedup || ':' || x.uid, now()
     FROM (SELECT user_id AS uid FROM shipping_line_accounts WHERE shipping_line_id = p_line
           UNION SELECT p_line_user) x WHERE x.uid IS NOT NULL
   ON CONFLICT DO NOTHING;
 END IF;
END $$;

-- Thông báo ngay khi ghi nhận cont rớt tàu còn tại cảng (hạn quyết định 3 ngày).
CREATE OR REPLACE FUNCTION notify_retained_departure() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b record;
BEGIN
 IF NEW.outcome <> 'RETAINED_AT_PORT' THEN RETURN NEW; END IF;
 SELECT eb.line_user_id, eb.shipping_line_id, v.vessel_name, v.voyage_number INTO b
   FROM export_bookings eb JOIN export_voyages v ON v.id = NEW.voyage_id WHERE eb.id = NEW.export_booking_id;
 PERFORM notify_rollover(NEW.carrier_id, b.line_user_id, b.shipping_line_id,
   'Container ' || NEW.container_no || ' rớt tàu ' || b.vessel_name || ' / ' || b.voyage_number,
   'Container còn tại cảng. Chủ hàng chọn đi chuyến sau hoặc lấy hàng về trước ' || to_char((NEW.recorded_at + interval '3 days') AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || '; phí lưu bãi tiếp tục phát sinh trong thời gian chờ.',
   jsonb_build_object('outcomeId', NEW.id, 'containerNo', NEW.container_no), 'rollover-retained:' || NEW.id, true, true);
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'notify_retained_departure %: %', NEW.id, SQLERRM; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_notify_retained_departure ON terminal_departure_outcomes;
CREATE TRIGGER trg_notify_retained_departure AFTER INSERT ON terminal_departure_outcomes
 FOR EACH ROW EXECUTE FUNCTION notify_retained_departure();

-- 1. Chủ hàng (Công ty vận tải) gửi quyết định
CREATE OR REPLACE FUNCTION request_export_rollover(p_outcome uuid, p_decision text, p_to_voyage uuid, p_actor uuid, p_note text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE o record; payer jsonb; why text; req uuid;
BEGIN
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
 IF p_decision NOT IN ('NEXT_VOYAGE','TAKE_BACK') THEN RAISE EXCEPTION 'Hướng xử lý không hợp lệ.' USING ERRCODE = 'P0001'; END IF;
 IF EXISTS (SELECT 1 FROM export_rollover_requests r WHERE r.outcome_id = p_outcome AND r.status IN ('PENDING_LINE','APPROVED')) THEN
   RAISE EXCEPTION 'Container đã có yêu cầu xử lý đang chờ hoặc đã được duyệt.' USING ERRCODE = 'P0001';
 END IF;
 IF NOT export_rollover_in_yard(o.container_id, o.visit_ids) THEN
   RAISE EXCEPTION 'Container không còn nằm trong bãi theo lượt tiếp nhận của chuyến cũ.' USING ERRCODE = 'P0001';
 END IF;
 IF p_decision = 'NEXT_VOYAGE' THEN
   IF p_to_voyage IS NULL THEN RAISE EXCEPTION 'Chọn chuyến tàu thay thế.' USING ERRCODE = 'P0001'; END IF;
   why := export_rollover_voyage_ok(o.voyage_id, p_to_voyage, o.port_of_discharge);
   IF why IS NOT NULL THEN RAISE EXCEPTION '%', why USING ERRCODE = 'P0001'; END IF;
 ELSIF p_to_voyage IS NOT NULL THEN
   RAISE EXCEPTION 'Lấy hàng về không chọn chuyến tàu.' USING ERRCODE = 'P0001';
 END IF;
 payer := export_rollover_payer(o.export_container_id);
 INSERT INTO export_rollover_requests (outcome_id, export_container_id, container_id, container_no, from_voyage_id, carrier_id,
        decision, to_voyage_id, payer, payer_causes, note, requested_by)
 VALUES (p_outcome, o.export_container_id, o.container_id, o.container_no, o.voyage_id, o.carrier_id,
        p_decision, CASE WHEN p_decision = 'NEXT_VOYAGE' THEN p_to_voyage END, payer->>'payer', payer->'causes', NULLIF(btrim(p_note),''), p_actor)
 RETURNING id INTO req;
 PERFORM notify_rollover(o.carrier_id, o.line_user_id, o.shipping_line_id,
   'Chủ hàng yêu cầu ' || CASE WHEN p_decision = 'NEXT_VOYAGE' THEN 'chuyển chuyến' ELSE 'lấy hàng về' END || ' cho container ' || o.container_no,
   CASE WHEN p_decision = 'NEXT_VOYAGE'
     THEN 'Chuyến đề nghị: ' || (SELECT vessel_name || ' / ' || voyage_number FROM export_voyages WHERE id = p_to_voyage) || '. Hãng tàu cần xác nhận còn chỗ.'
     ELSE 'Hãng tàu cần xác nhận cho chủ hàng lấy hàng về.' END,
   jsonb_build_object('outcomeId', p_outcome, 'requestId', req, 'containerNo', o.container_no), 'rollover-request:' || req, false, true);
 RETURN req;
END $$;

-- 2. Chủ hàng hủy yêu cầu đang chờ hãng tàu
CREATE OR REPLACE FUNCTION cancel_export_rollover(p_request uuid, p_actor uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
 SELECT * INTO r FROM export_rollover_requests WHERE id = p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy yêu cầu.' USING ERRCODE = 'P0001'; END IF;
 IF NOT EXISTS (SELECT 1 FROM carrier_users cu JOIN users u ON u.id = cu.user_id WHERE cu.user_id = p_actor AND u.is_active AND cu.carrier_id = r.carrier_id) THEN
   RAISE EXCEPTION 'Chỉ chủ hàng đã gửi yêu cầu được hủy.' USING ERRCODE = 'P0001';
 END IF;
 IF r.status <> 'PENDING_LINE' THEN RAISE EXCEPTION 'Chỉ hủy được yêu cầu đang chờ hãng tàu xác nhận.' USING ERRCODE = 'P0001'; END IF;
 UPDATE export_rollover_requests SET status = 'CANCELLED', decided_by = p_actor, decided_at = now(), decision_note = 'Chủ hàng hủy yêu cầu' WHERE id = p_request;
END $$;

-- 3. Hãng tàu xác nhận / từ chối. Duyệt đi chuyến sau thì chuyển hồ sơ sang chuyến mới; tính phí lưu bãi nếu lỗi phía chủ hàng.
CREATE OR REPLACE FUNCTION decide_export_rollover(p_request uuid, p_actor uuid, p_approve boolean, p_note text,
                                                  p_rate20 numeric, p_rate40 numeric, p_free_days integer)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r record; o record; src record; ob record; tv record; why text; nb uuid; nc uuid; seq integer; bno text;
        start_at timestamptz; end_at timestamptz; days integer := 0; rate numeric; fee numeric := 0; code text; gate_booking record;
        voyage_label text;
BEGIN
 SELECT * INTO r FROM export_rollover_requests WHERE id = p_request FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy yêu cầu.' USING ERRCODE = 'P0001'; END IF;
 SELECT o2.*, b.line_user_id, b.shipping_line_id, b.port_of_discharge INTO o
   FROM terminal_departure_outcomes o2 JOIN export_bookings b ON b.id = o2.export_booking_id WHERE o2.id = r.outcome_id FOR UPDATE OF o2;
 IF NOT export_rollover_actor_is_line(p_actor, o.line_user_id, o.shipping_line_id) THEN
   RAISE EXCEPTION 'Chỉ hãng tàu của hồ sơ xuất được xác nhận yêu cầu này.' USING ERRCODE = 'P0001';
 END IF;
 IF r.status <> 'PENDING_LINE' THEN RAISE EXCEPTION 'Yêu cầu không còn ở trạng thái chờ hãng tàu xác nhận.' USING ERRCODE = 'P0001'; END IF;

 IF NOT p_approve THEN
   IF NULLIF(btrim(p_note),'') IS NULL THEN RAISE EXCEPTION 'Nhập lý do từ chối để chủ hàng chọn lại.' USING ERRCODE = 'P0001'; END IF;
   UPDATE export_rollover_requests SET status = 'REJECTED', decided_by = p_actor, decided_at = now(), decision_note = btrim(p_note) WHERE id = p_request;
   PERFORM notify_rollover(r.carrier_id, NULL, NULL, 'Hãng tàu từ chối yêu cầu xử lý container ' || r.container_no,
     'Lý do: ' || btrim(p_note) || '. Vui lòng chọn lại hướng xử lý.', jsonb_build_object('outcomeId', r.outcome_id, 'requestId', r.id),
     'rollover-reject:' || r.id, true, false);
   RETURN jsonb_build_object('status', 'REJECTED');
 END IF;

 -- Kiểm tra lại tại thời điểm duyệt (chuyến có thể đã rời / cont có thể đã bị di chuyển)
 IF NOT export_rollover_in_yard(o.container_id, o.visit_ids) THEN
   RAISE EXCEPTION 'Container không còn nằm trong bãi theo lượt tiếp nhận của chuyến cũ.' USING ERRCODE = 'P0001';
 END IF;
 IF EXISTS (SELECT 1 FROM export_booking_containers WHERE container_id = r.container_id AND active) THEN
   RAISE EXCEPTION 'Container đang thuộc một hồ sơ xuất khác còn hiệu lực.' USING ERRCODE = 'P0001';
 END IF;
 SELECT * INTO src FROM export_booking_containers WHERE id = r.export_container_id;
 SELECT * INTO ob FROM export_bookings WHERE id = src.export_booking_id;
 start_at := greatest(o.recorded_at, COALESCE(src.gate_in_at, o.recorded_at) + make_interval(days => COALESCE(p_free_days, 0)));

 IF r.decision = 'NEXT_VOYAGE' THEN
   why := export_rollover_voyage_ok(o.voyage_id, r.to_voyage_id, o.port_of_discharge);
   IF why IS NOT NULL THEN RAISE EXCEPTION '%', why USING ERRCODE = 'P0001'; END IF;
   SELECT * INTO tv FROM export_voyages WHERE id = r.to_voyage_id FOR UPDATE;
   end_at := tv.etd;
   voyage_label := tv.vessel_name || ' / ' || tv.voyage_number;
   seq := 1 + (SELECT count(*) FROM export_rollover_requests x WHERE x.container_id = r.container_id AND x.decision = 'NEXT_VOYAGE' AND x.status = 'APPROVED');
   bno := ob.booking_no || '-R' || seq;
   WHILE EXISTS (SELECT 1 FROM export_bookings WHERE booking_no = bno) LOOP seq := seq + 1; bno := ob.booking_no || '-R' || seq; END LOOP;
   nb := gen_random_uuid(); nc := gen_random_uuid();
   INSERT INTO export_bookings (id, request_id, request_hash, carrier_id, line_user_id, voyage_id, booking_no, container_type_code, quantity,
          commodity_description, status, port_status, si, si_status, freight_paid, created_by, shipper_name, shipper_customer_id,
          port_of_discharge, equipment_size_type, required_grade, allocation_mode, total_qty, gated_in_full_qty)
   VALUES (nb, gen_random_uuid(), 'rollover:' || r.id, ob.carrier_id, tv.line_user_id, tv.id, bno, ob.container_type_code, 1,
          ob.commodity_description, 'GateIn', 'Accepted', ob.si, ob.si_status, ob.freight_paid, p_actor, ob.shipper_name, ob.shipper_customer_id,
          COALESCE(NULLIF(ob.port_of_discharge,''), tv.port_of_discharge), ob.equipment_size_type, ob.required_grade, ob.allocation_mode, 1, 1);
   INSERT INTO export_booking_containers (id, export_booking_id, container_id, declaration_id, container_no, type_code, seal_number, vgm_kg,
          cargo_type, target_temperature, un_number, dg_class, customs_document_url, customs_cleared, status, active, gate_in_at)
   VALUES (nc, nb, src.container_id, src.declaration_id, src.container_no, src.type_code, src.seal_number, src.vgm_kg,
          src.cargo_type, src.target_temperature, src.un_number, src.dg_class, src.customs_document_url, src.customs_cleared, 'GateIn', true, src.gate_in_at);
   -- Lượt tiếp nhận cổng (cont đang nằm bãi) thuộc hồ sơ mới
   UPDATE export_gate_links SET export_booking_id = nb, export_container_id = nc WHERE export_container_id = src.id;
   UPDATE export_transport_links SET export_container_id = nc WHERE export_container_id = src.id;
   INSERT INTO export_history (id, export_booking_id, voyage_id, event, actor_id, description) VALUES
     (gen_random_uuid(), ob.id, o.voyage_id, 'RolledOver', p_actor, src.container_no || ': chuyển sang chuyến ' || tv.vessel_name || ' / ' || tv.voyage_number || ' (hồ sơ ' || bno || ').'),
     (gen_random_uuid(), nb, tv.id, 'RolledIn', p_actor, src.container_no || ': nhận từ chuyến rớt tàu, hồ sơ gốc ' || ob.booking_no || '.');
   INSERT INTO export_outbox (id, export_booking_id, voyage_id, version, event, payload, delivered_at)
   VALUES (gen_random_uuid(), nb, tv.id, 1, 'RolledIn', jsonb_build_object('fromBooking', ob.id, 'fromVoyage', o.voyage_id, 'container', src.container_no, 'requestId', r.id), now());
 ELSE
   end_at := now();
 END IF;

 IF r.payer = 'CARRIER' AND end_at > start_at THEN
   days := ceil(extract(epoch FROM (end_at - start_at)) / 86400.0)::integer;
   rate := CASE WHEN left(COALESCE(src.type_code,''), 1) = '2' THEN p_rate20 ELSE p_rate40 END;
   fee := days * rate;
 END IF;
 IF fee > 0 THEN
   code := 'LB-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(r.id::text), 1, 4));
   SELECT b.id, b.booking_code INTO gate_booking FROM export_gate_links l JOIN bookings b ON b.id = l.gate_booking_id
    WHERE l.export_container_id = COALESCE(nc, src.id) LIMIT 1;
   INSERT INTO yard_shifting_charges (code, source_key, container_no, booking_id, booking_code, carrier_id, moves, amount, reason)
   VALUES (code, 'ROLLOVER:' || r.id, src.container_no, gate_booking.id, COALESCE(gate_booking.booking_code, ob.booking_no), r.carrier_id, 1, fee,
     'Phí lưu bãi do rớt tàu ' || days || ' ngày (' || to_char(start_at AT TIME ZONE 'Asia/Ho_Chi_Minh','DD/MM') || ' → '
       || to_char(end_at AT TIME ZONE 'Asia/Ho_Chi_Minh','DD/MM') || ', ' || array_to_string(ARRAY(SELECT jsonb_array_elements_text(r.payer_causes)), ', ') || ')');
 END IF;

 UPDATE export_rollover_requests SET status = 'APPROVED', decided_by = p_actor, decided_at = now(), decision_note = NULLIF(btrim(p_note),''),
        new_export_booking_id = nb, new_export_container_id = nc, storage_days = days, storage_fee_vnd = fee, storage_charge_code = code
  WHERE id = p_request;
 PERFORM notify_rollover(r.carrier_id, NULL, NULL,
   'Hãng tàu đã duyệt ' || CASE WHEN r.decision = 'NEXT_VOYAGE' THEN 'chuyển chuyến' ELSE 'lấy hàng về' END || ' cho container ' || r.container_no,
   CASE WHEN r.decision = 'NEXT_VOYAGE' THEN 'Container đi chuyến ' || voyage_label || ' (hồ sơ ' || bno || '). '
        ELSE 'Đặt lịch lấy container ra khỏi cảng. ' END
   || CASE WHEN fee > 0 THEN 'Phí lưu bãi ' || to_char(fee, 'FM999G999G999') || ' đ (' || code || ') cần thanh toán trước khi '
        || CASE WHEN r.decision = 'NEXT_VOYAGE' THEN 'xếp tàu.' ELSE 'xuất cổng.' END ELSE 'Không phát sinh phí lưu bãi cho chủ hàng.' END,
   jsonb_build_object('outcomeId', r.outcome_id, 'requestId', r.id, 'chargeCode', code), 'rollover-approve:' || r.id, true, false);
 RETURN jsonb_build_object('status', 'APPROVED', 'newBookingNo', bno, 'storageDays', days, 'storageFee', fee, 'chargeCode', code);
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_114','Export roll-over: shipper decides next voyage or take back, line confirms, storage fee by fault') ON CONFLICT DO NOTHING;
COMMIT;
