BEGIN;

-- The order identifies the consignment before the truck arrives. Keep that
-- association separate from export_gate_links, which represents actual receipt.
CREATE TABLE IF NOT EXISTS export_transport_links (
 gate_booking_id uuid PRIMARY KEY REFERENCES bookings(id),
 export_container_id uuid NOT NULL REFERENCES export_booking_containers(id),
 container_visit_id uuid NOT NULL REFERENCES container_visits(id),
 registration_id uuid NOT NULL REFERENCES eport_service_registrations(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_export_transport_container ON export_transport_links(export_container_id);

CREATE OR REPLACE FUNCTION record_linked_export_receipt(p_booking uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE item record; receipt record; current_link record; event_uuid uuid;
BEGIN
 PERFORM b.id FROM export_bookings b JOIN export_booking_containers e ON e.export_booking_id=b.id
   JOIN export_transport_links a ON a.export_container_id=e.id WHERE a.gate_booking_id=p_booking FOR UPDATE OF b;
 PERFORM e.id FROM export_booking_containers e JOIN export_transport_links a ON a.export_container_id=e.id
   WHERE a.gate_booking_id=p_booking FOR UPDATE OF e;
 SELECT a.*,e.export_booking_id,e.container_id,e.container_no,e.seal_number,e.vgm_kg,e.cargo_type,
   e.status AS export_status,e.active,b.voyage_id,b.status AS booking_status,b.port_status,v.departed_at,
   g.status::text AS gate_booking_status,cv.visit_status
 INTO item FROM export_transport_links a
 JOIN export_booking_containers e ON e.id=a.export_container_id
 JOIN export_bookings b ON b.id=e.export_booking_id JOIN export_voyages v ON v.id=b.voyage_id
 JOIN bookings g ON g.id=a.gate_booking_id
 JOIN booking_containers bc ON bc.booking_id=g.id AND bc.container_id=e.container_id AND bc.container_visit_id=a.container_visit_id
 JOIN container_visits cv ON cv.id=bc.container_visit_id AND cv.container_id=bc.container_id
 JOIN container_declarations d ON d.id=bc.declaration_id AND d.container_id=e.container_id
 WHERE a.gate_booking_id=p_booking AND cv.declaration_id=bc.declaration_id
   AND upper(trim(d.seal_number))=upper(trim(e.seal_number)) AND d.gross_weight_kg=e.vgm_kg
   AND d.cargo_type::text=e.cargo_type AND d.load_status::text='full';
 IF NOT FOUND THEN RETURN; END IF;
 IF item.gate_booking_status IN ('canceled','rejected','expired') OR item.export_status IN ('Loaded','Excluded','Rolled')
   OR NOT item.active OR item.departed_at IS NOT NULL THEN RETURN; END IF;
 IF item.port_status<>'Accepted' OR item.booking_status NOT IN ('ContainersDeclared','GateIn') THEN RETURN; END IF;
 SELECT t.id,COALESCE(t.completed_at,t.checked_at) AS occurred_at,t.actual_seal_number INTO receipt
 FROM gate_transactions t WHERE t.booking_id=p_booking AND t.gate_type='gate_in' AND t.status='completed'
   AND upper(trim(t.container_number))=upper(trim(item.container_no))
 ORDER BY COALESCE(t.completed_at,t.checked_at),t.id LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 IF receipt.occurred_at>now() OR item.visit_status<>'active' THEN RETURN; END IF;
 IF NULLIF(trim(receipt.actual_seal_number),'') IS NOT NULL AND upper(trim(receipt.actual_seal_number))<>upper(trim(item.seal_number)) THEN
   RAISE EXCEPTION 'Seal thực tế không khớp hồ sơ xuất đã liên kết.' USING ERRCODE='23514';
 END IF;
 SELECT * INTO current_link FROM export_gate_links WHERE gate_booking_id=p_booking;
 IF FOUND AND current_link.export_container_id<>item.export_container_id THEN
   RAISE EXCEPTION 'Booking vận chuyển đã liên kết hồ sơ xuất khác.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM export_gate_links WHERE export_container_id=item.export_container_id AND gate_booking_id<>p_booking) THEN
   RAISE EXCEPTION 'Hồ sơ xuất đã có lượt tiếp nhận khác.' USING ERRCODE='23514';
 END IF;
 INSERT INTO export_gate_links(gate_booking_id,export_booking_id,export_container_id)
 VALUES(p_booking,item.export_booking_id,item.export_container_id) ON CONFLICT DO NOTHING;
 IF item.export_status='GateIn' THEN RETURN; END IF;
 UPDATE export_booking_containers SET status='GateIn',gate_in_at=receipt.occurred_at WHERE id=item.export_container_id AND status='Expected';
 UPDATE export_bookings SET status='GateIn',version=version+1,updated_at=now() WHERE id=item.export_booking_id;
 UPDATE terminal_vessel_calls SET version=version+1 WHERE call_key='export:'||item.voyage_id::text;
 event_uuid:=gen_random_uuid();
 INSERT INTO export_history(id,export_booking_id,voyage_id,event,description)
 VALUES(gen_random_uuid(),item.export_booking_id,item.voyage_id,'IntakeLinkedAutomatically',
   'Tự liên kết Gate In từ booking ePort đã xác định hồ sơ xuất: '||p_booking||', lượt bãi '||item.container_visit_id||'. Giữ nguyên kết quả thông quan.');
 INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
 SELECT event_uuid,b.id,b.voyage_id,b.version,'IntakeLinkedAutomatically',
   jsonb_build_object('gateBookingId',p_booking,'exportContainerId',item.export_container_id,'visitId',item.container_visit_id,'occurredAt',receipt.occurred_at),now()
 FROM export_bookings b WHERE b.id=item.export_booking_id;
END $$;

CREATE OR REPLACE FUNCTION bind_export_transport_booking(p_booking uuid,p_registration uuid,p_number text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE registration record; candidate record; source_id uuid; source_text text; previous record; matches integer;
BEGIN
 SELECT * INTO registration FROM eport_service_registrations WHERE id=p_registration OR draft_id=p_registration;
 IF NOT FOUND OR upper(COALESCE(registration.snapshot#>>'{content,flow}',''))<>'EXPORT' THEN RETURN NULL; END IF;
 IF COALESCE(registration.snapshot#>>'{content,source,bookingMode}','')<>'LINKED'
    AND COALESCE(registration.snapshot#>>'{sourceSnapshot,verificationStatus}','')<>'SOURCE_LINKED' THEN RETURN NULL; END IF;
 source_text:=COALESCE(NULLIF(registration.snapshot#>>'{content,source,bookingId}',''),registration.snapshot#>>'{sourceSnapshot,id}');
 IF source_text IS NULL OR source_text!~*'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
 source_id:=source_text::uuid;
 PERFORM id FROM bookings WHERE id=p_booking FOR UPDATE;
 -- An explicit source booking plus its exact container/cargo occurrence is
 -- authoritative even when the transport and shipping declarations differ.
 SELECT count(*) INTO matches FROM export_booking_containers e
 JOIN export_bookings b ON b.id=e.export_booking_id JOIN bookings g ON g.id=p_booking
 JOIN booking_containers bc ON bc.booking_id=g.id AND bc.container_id=e.container_id
 JOIN container_visits cv ON cv.id=bc.container_visit_id AND cv.container_id=e.container_id
 JOIN container_declarations d ON d.id=bc.declaration_id AND d.container_id=e.container_id
 WHERE b.id=source_id AND e.active AND e.status IN ('Expected','GateIn')
   AND b.port_status='Accepted' AND b.status IN ('ContainersDeclared','GateIn')
   AND upper(trim(e.container_no))=upper(trim(p_number)) AND g.booking_type::text='dropoff'
   AND g.carrier_id=registration.carrier_id AND b.carrier_id=g.carrier_id AND d.carrier_id=g.carrier_id
   AND cv.declaration_id=bc.declaration_id AND cv.visit_status IN ('planned','active')
   AND d.load_status::text='full' AND upper(trim(d.seal_number))=upper(trim(e.seal_number))
   AND d.gross_weight_kg=e.vgm_kg AND d.cargo_type::text=e.cargo_type;
 IF matches<>1 THEN RAISE EXCEPTION 'Không xác định duy nhất container của booking xuất gốc và lượt vận chuyển đã đăng ký.' USING ERRCODE='23514'; END IF;
 SELECT e.id,bc.container_visit_id INTO candidate FROM export_booking_containers e
 JOIN booking_containers bc ON bc.container_id=e.container_id AND bc.booking_id=p_booking
 WHERE e.export_booking_id=source_id AND upper(trim(e.container_no))=upper(trim(p_number)) AND e.active;
 SELECT * INTO previous FROM export_transport_links WHERE gate_booking_id=p_booking;
 IF FOUND AND (previous.export_container_id<>candidate.id OR previous.container_visit_id<>candidate.container_visit_id OR previous.registration_id<>registration.id) THEN
   RAISE EXCEPTION 'Không thể đổi nguồn của lượt vận chuyển đã liên kết.' USING ERRCODE='23514';
 END IF;
 INSERT INTO export_transport_links(gate_booking_id,export_container_id,container_visit_id,registration_id)
 VALUES(p_booking,candidate.id,candidate.container_visit_id,registration.id) ON CONFLICT DO NOTHING;
 PERFORM record_linked_export_receipt(p_booking);
 RETURN candidate.id;
END $$;

CREATE OR REPLACE FUNCTION auto_record_export_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.gate_type='gate_in' AND NEW.status='completed' THEN PERFORM record_linked_export_receipt(NEW.booking_id); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_z_auto_export_receipt ON gate_transactions;
CREATE TRIGGER trg_z_auto_export_receipt AFTER INSERT OR UPDATE ON gate_transactions FOR EACH ROW EXECUTE FUNCTION auto_record_export_receipt();
-- Gate In lifecycle triggers may activate the stay after recording passage.
CREATE OR REPLACE FUNCTION auto_record_export_visit_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE linked record;
BEGIN
 IF NEW.visit_status='active' THEN
   FOR linked IN SELECT gate_booking_id FROM export_transport_links WHERE container_visit_id=NEW.id LOOP
     PERFORM record_linked_export_receipt(linked.gate_booking_id);
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_z_auto_export_visit_receipt ON container_visits;
CREATE TRIGGER trg_z_auto_export_visit_receipt AFTER INSERT OR UPDATE OF visit_status ON container_visits
 FOR EACH ROW EXECUTE FUNCTION auto_record_export_visit_receipt();

-- Publish physical inventory from the issued inspection of the exact dropoff,
-- never from a preallocation or another voyage's task for the same equipment.
CREATE OR REPLACE FUNCTION complete_dropoff_yard_position(p_booking uuid,p_number text,p_actor uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE receipt record; destination record; existing record; new_position uuid;
BEGIN
 SELECT bc.container_id,bc.container_visit_id,e.location_code,e.issued_at,t."Id" AS task_id,t."ToLocation" AS approved_slot
 INTO receipt FROM bookings b JOIN booking_containers bc ON bc.booking_id=b.id
 JOIN containers c ON c.id=bc.container_id JOIN container_visits cv ON cv.id=bc.container_visit_id AND cv.container_id=c.id
 JOIN yard_tasks t ON t.booking_id=b.id AND t.container_visit_id=cv.id AND t."ContainerId"=c.id AND NOT t."IsDeleted"
 JOIN eir_transactions e ON e.container_visit_id=cv.id AND e.declaration_id=bc.declaration_id
   AND e.eir_status='issued' AND e.source_system='yard_inspection' AND e.raw_payload->>'sourceBookingId'=b.id::text
 WHERE b.id=p_booking AND b.booking_type::text='dropoff' AND b.status::text NOT IN ('canceled','rejected','expired')
   AND upper(trim(c.container_no))=upper(trim(p_number)) AND cv.visit_status='active'
   AND t."OperationType"='Unload' AND t."CreatedAt">=cv.started_at
   AND EXISTS(SELECT 1 FROM gate_transactions g WHERE g.booking_id=b.id AND g.gate_type='gate_in' AND g.status='completed'
     AND upper(trim(g.container_number))=upper(trim(c.container_no)) AND COALESCE(g.completed_at,g.checked_at)<=e.issued_at)
 ORDER BY e.issued_at DESC,t."CreatedAt" DESC LIMIT 1;
 IF NOT FOUND OR NULLIF(receipt.location_code,'') IS NULL OR yard_position_code(receipt.location_code)<>yard_position_code(receipt.approved_slot) THEN
   RAISE EXCEPTION 'Chưa có xác nhận giao nhận tại đúng ô bãi của booking.' USING ERRCODE='23514';
 END IF;
 PERFORM id FROM containers WHERE id=receipt.container_id FOR UPDATE;
 SELECT s.*,b.code INTO destination FROM yard_slots s JOIN yard_blocks b ON b.id=s.block_id
 WHERE yard_position_code(concat_ws('.',b.code,s.bay,s.row_no,s.tier))=yard_position_code(receipt.location_code) FOR UPDATE OF s;
 IF NOT FOUND OR destination.status::text='maintenance' THEN RAISE EXCEPTION 'Ô bãi xác nhận không tồn tại hoặc đang bảo trì.' USING ERRCODE='23514'; END IF;
 SELECT * INTO existing FROM container_positions WHERE container_id=receipt.container_id AND is_current FOR UPDATE;
 IF FOUND THEN
   IF existing.slot_id<>destination.id THEN RAISE EXCEPTION 'Container đã có vị trí thực tế khác; cần dùng tác nghiệp đảo chuyển.' USING ERRCODE='23514'; END IF;
   RETURN existing.id;
 END IF;
 IF EXISTS(SELECT 1 FROM container_positions p JOIN yard_slots s ON s.id=p.slot_id WHERE p.is_current
   AND p.container_id<>receipt.container_id AND s.block_id=destination.block_id AND s.row_no=destination.row_no AND s.tier=destination.tier
   AND int4range(s.module_start,s.module_start+COALESCE(s.module_span,1),'[)') && int4range(destination.module_start,destination.module_start+COALESCE(destination.module_span,1),'[)'))
   OR EXISTS(SELECT 1 FROM yard_slot_reservations r JOIN yard_slots s ON s.id=r.slot_id
     WHERE r.container_id<>receipt.container_id AND r.reserved_from<=now() AND (r.reserved_to IS NULL OR r.reserved_to>now())
       AND s.block_id=destination.block_id AND s.row_no=destination.row_no AND s.tier=destination.tier
       AND int4range(s.module_start,s.module_start+COALESCE(s.module_span,1),'[)') && int4range(destination.module_start,destination.module_start+COALESCE(destination.module_span,1),'[)')) THEN
   RAISE EXCEPTION 'Ô bãi hoặc khoảng chiếm chỗ đã thuộc container khác.' USING ERRCODE='23514';
 END IF;
 new_position:=gen_random_uuid();
 INSERT INTO container_positions(id,container_id,slot_id,placed_by,placed_at,is_current)
 VALUES(new_position,receipt.container_id,destination.id,p_actor,receipt.issued_at,true);
 UPDATE yard_slots SET status='occupied'::yard_slot_status WHERE id=destination.id;
 UPDATE containers SET status='in_yard'::container_status,updated_at=now() WHERE id=receipt.container_id;
 UPDATE yard_tasks SET "CompletedLocation"=yard_position_code(receipt.location_code),"EndTime"=COALESCE("EndTime",receipt.issued_at),"UpdatedAt"=now() WHERE "Id"=receipt.task_id;
 RETURN new_position;
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_094','Automatic export receipt from linked transport booking and physical placement from exact issued yard inspection') ON CONFLICT DO NOTHING;
COMMIT;
