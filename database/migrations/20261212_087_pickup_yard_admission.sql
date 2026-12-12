BEGIN;
-- A reservation/manifest is not physical receipt. Check the exact booked stay.
CREATE OR REPLACE FUNCTION pickup_yard_block_reason(p_booking uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE b record; item record; m record; cargo jsonb; box jsonb; found_source boolean; arrived boolean;
BEGIN
 SELECT id,booking_code,booking_type::text AS kind INTO b FROM bookings WHERE id=p_booking;
 IF NOT FOUND OR b.kind <> 'pickup' THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM booking_containers WHERE booking_id=p_booking) THEN
   RETURN 'Chưa có container hợp lệ cho lệnh lấy hàng.';
 END IF;
 FOR item IN SELECT c.id,c.container_no,c.status::text AS physical_status,
   v.id AS visit_id,v.visit_status,v.started_at,v.source_type,v.source_reference,v.vessel_call_id
   FROM booking_containers bc JOIN containers c ON c.id=bc.container_id
   LEFT JOIN container_visits v ON v.id=bc.container_visit_id AND v.container_id=c.id
   WHERE bc.booking_id=p_booking ORDER BY c.id
 LOOP
   found_source:=false;
   FOR m IN SELECT id,payload FROM shipping_manifests sm
     WHERE upper(COALESCE(payload->>'direction','IMPORT')) NOT IN ('EXPORT','XUẤT KHẨU') AND (
       EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(payload->'generatedBookings','[]')) g
         WHERE COALESCE(g->>'id',g->>'bookingCode')=b.booking_code)
       OR (item.source_type='port_vessel' AND item.source_reference IN (sm.id::text,payload->>'manifestNumber')))
   LOOP
     found_source:=true;
     SELECT EXISTS(SELECT 1 FROM terminal_vessel_calls t WHERE t.arrived_at<=now() AND (
       t.call_key='manifest:'||m.id::text OR
       EXISTS(SELECT 1 FROM shipping_line_documents d WHERE d.kind='VOYAGE'
         AND upper(trim(d.data->>'vesselName'))=upper(trim(m.payload->>'vesselName'))
         AND upper(trim(d.data->>'voyageNumber'))=upper(trim(m.payload->>'voyageNumber'))
         AND t.call_key='voyage:'||d.doc_key) OR
       EXISTS(SELECT 1 FROM export_voyages e WHERE upper(trim(e.vessel_name))=upper(trim(m.payload->>'vesselName'))
         AND upper(trim(e.voyage_number))=upper(trim(m.payload->>'voyageNumber')) AND t.call_key='export:'||e.id::text)
     )) INTO arrived;
     IF NOT arrived THEN RETURN item.container_no||': Chưa xác nhận tàu cập cảng.'; END IF;
     IF jsonb_array_length(COALESCE(m.payload->'bills','[]'))>0 THEN
       SELECT COALESCE(jsonb_agg(c),'[]'::jsonb) INTO cargo FROM jsonb_array_elements(m.payload->'bills') bill
         CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bill->'containers','[]')) c;
     ELSE cargo:=COALESCE(m.payload->'containers',m.payload->'records','[]'); END IF;
     SELECT c INTO box FROM jsonb_array_elements(cargo) c
       WHERE upper(COALESCE(c->>'containerNumber',c->>'containerNo'))=upper(item.container_no) LIMIT 1;
     IF box IS NULL OR COALESCE(box->>'dischargeStatus','')<>'IN_YARD' THEN
       RETURN item.container_no||': Chưa xác nhận hạ bãi.';
     END IF;
   END LOOP;
   IF item.vessel_call_id IS NOT NULL THEN
     found_source:=true;
     IF NOT EXISTS(SELECT 1 FROM vessel_calls WHERE id=item.vessel_call_id AND ata<=now()) THEN
       RETURN item.container_no||': Chưa xác nhận tàu cập cảng.';
     END IF;
   END IF;
   IF item.source_type='port_vessel' AND NOT found_source THEN
     RETURN item.container_no||': Chưa xác định chuyến tàu của lượt nhập bãi.';
   END IF;
   IF item.visit_id IS NULL OR item.visit_status<>'active' OR item.started_at IS NULL OR item.started_at>now()
      OR item.physical_status NOT IN ('in_yard','stored') THEN
     RETURN item.container_no||': Container chưa có trong bãi ở lượt lấy hàng này.';
   END IF;
   IF NOT EXISTS(SELECT 1 FROM container_positions p JOIN yard_slots s ON s.id=p.slot_id
     WHERE p.container_id=item.id AND p.is_current AND p.removed_at IS NULL
       AND p.placed_at>=item.started_at AND p.placed_at<=now()) THEN
     RETURN item.container_no||': Chưa có vị trí thực tế trong bãi. Chưa thể gọi xe lấy hàng.';
   END IF;
 END LOOP;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION assert_pickup_yard_ready(p_booking uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE reason text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM bookings WHERE id=p_booking AND booking_type::text='pickup') THEN RETURN; END IF;
 -- Match loading's container -> position -> visit lock order. No physical state is written.
 PERFORM c.id FROM containers c JOIN booking_containers bc ON bc.container_id=c.id
   WHERE bc.booking_id=p_booking ORDER BY c.id FOR UPDATE OF c;
 PERFORM p.id FROM container_positions p JOIN booking_containers bc ON bc.container_id=p.container_id
   WHERE bc.booking_id=p_booking AND p.is_current ORDER BY p.id FOR UPDATE OF p;
 PERFORM v.id FROM container_visits v JOIN booking_containers bc ON bc.container_visit_id=v.id
   WHERE bc.booking_id=p_booking ORDER BY v.id FOR UPDATE OF v;
 reason:=pickup_yard_block_reason(p_booking);
 IF reason IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='23514',CONSTRAINT='pickup_yard_ready',MESSAGE=reason; END IF;
END $$;
CREATE OR REPLACE FUNCTION guard_pickup_yard_admission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_booking uuid;
BEGIN
 IF TG_TABLE_NAME='gate_entry_orders' THEN
   IF NEW.status NOT IN ('pending_ack','active') THEN RETURN NEW; END IF;
   target_booking:=NEW.booking_id;
 ELSIF TG_TABLE_NAME='gate_transactions' THEN
   IF NEW.gate_type::text<>'gate_in' OR NEW.status::text<>'completed' THEN RETURN NEW; END IF;
   IF TG_OP='UPDATE' AND OLD.status::text='completed' THEN RETURN NEW; END IF;
   target_booking:=NEW.booking_id;
 ELSE
   IF NEW.action<>'open' OR NEW.gate_code<>'GATE-01' OR NEW.entry_order_id IS NULL THEN RETURN NEW; END IF;
   SELECT booking_id INTO target_booking FROM gate_entry_orders WHERE id=NEW.entry_order_id;
 END IF;
 PERFORM assert_pickup_yard_ready(target_booking);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_pickup_yard_entry ON gate_entry_orders;
CREATE TRIGGER trg_pickup_yard_entry BEFORE INSERT OR UPDATE OF status ON gate_entry_orders
 FOR EACH ROW EXECUTE FUNCTION guard_pickup_yard_admission();
DROP TRIGGER IF EXISTS trg_pickup_yard_passage ON gate_transactions;
CREATE TRIGGER trg_pickup_yard_passage BEFORE INSERT OR UPDATE ON gate_transactions
 FOR EACH ROW EXECUTE FUNCTION guard_pickup_yard_admission();
DROP TRIGGER IF EXISTS trg_pickup_yard_barrier ON gate_barrier_commands;
CREATE TRIGGER trg_pickup_yard_barrier BEFORE INSERT OR UPDATE OF status,hardware_requested_at ON gate_barrier_commands
 FOR EACH ROW EXECUTE FUNCTION guard_pickup_yard_admission();
INSERT INTO nexusport_schema_versions(version,description)
 VALUES('20261212_087','Require actual vessel arrival, discharge and exact-stay yard position before pickup admission')
 ON CONFLICT(version) DO NOTHING;
COMMIT;
