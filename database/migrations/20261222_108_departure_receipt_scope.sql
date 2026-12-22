BEGIN;
CREATE OR REPLACE FUNCTION export_departure_at_port(p_export_container uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT e.gate_in_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM gate_transactions g WHERE g.gate_type='gate_in' AND g.status='completed'
   AND g.booking_id IN (SELECT gate_booking_id FROM export_transport_links WHERE export_container_id=e.id
     UNION SELECT gate_booking_id FROM export_gate_links WHERE export_container_id=e.id))
 OR EXISTS(SELECT 1 FROM container_visits v JOIN booking_containers bc ON bc.container_visit_id=v.id AND bc.container_id=e.container_id
   WHERE v.container_id=e.container_id AND v.started_at IS NOT NULL AND v.visit_status IN ('active','completed')
   AND bc.booking_id IN (SELECT gate_booking_id FROM export_transport_links WHERE export_container_id=e.id
     UNION SELECT gate_booking_id FROM export_gate_links WHERE export_container_id=e.id))
 FROM export_booking_containers e WHERE e.id=p_export_container
$$;
CREATE OR REPLACE FUNCTION guard_departure_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid;
BEGIN
 IF TG_TABLE_NAME='export_transport_links' THEN
   IF EXISTS(SELECT 1 FROM terminal_departure_outcomes WHERE export_container_id=NEW.export_container_id) THEN
     RAISE EXCEPTION 'Chuyến đã rời cảng; không được mở tiếp nhận container của chuyến cũ.' USING ERRCODE='23514';
   END IF; RETURN NEW;
 ELSIF TG_TABLE_NAME='gate_entry_orders' THEN
   IF NEW.status NOT IN ('pending_ack','active') THEN RETURN NEW; END IF; target:=NEW.booking_id;
 ELSE
   IF NEW.gate_type::text<>'gate_in' OR NEW.status::text<>'completed' THEN RETURN NEW; END IF;
   IF TG_OP='UPDATE' AND OLD.status::text='completed' THEN RETURN NEW; END IF; target:=NEW.booking_id;
 END IF;
 IF EXISTS(SELECT 1 FROM terminal_departure_outcomes o WHERE target=ANY(o.gate_booking_ids)
   OR EXISTS(SELECT 1 FROM export_transport_links a WHERE a.gate_booking_id=target AND a.export_container_id=o.export_container_id)
   OR EXISTS(SELECT 1 FROM export_gate_links a WHERE a.gate_booking_id=target AND a.export_container_id=o.export_container_id)) THEN
   RAISE EXCEPTION 'Lượt tiếp nhận đã đóng do tàu rời cảng; không cho vào lấy/hạ theo chuyến cũ.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_108','Use exact receipt evidence in departure confirmation and block entry through late source links') ON CONFLICT DO NOTHING;
COMMIT;
