BEGIN;
-- A pickup references an existing stay; a manifest allocation is not a move.
CREATE OR REPLACE FUNCTION pickup_actual_position(p_booking text,p_number text)
RETURNS TABLE(container_id uuid,visit_id uuid,position_id uuid,slot_id uuid,block text,bay integer,row_no integer,tier integer,location text)
LANGUAGE sql STABLE AS $$
 SELECT c.id,v.id,p.id,s.id,bl.code,s.bay::integer,s.row_no::integer,s.tier::integer,
 concat_ws('.',bl.code,lpad(s.bay::text,2,'0'),lpad(s.row_no::text,2,'0'),s.tier)
 FROM bookings b JOIN booking_containers bc ON bc.booking_id=b.id
 JOIN containers c ON c.id=bc.container_id
 JOIN container_visits v ON v.id=bc.container_visit_id AND v.container_id=c.id AND v.visit_status='active'
 JOIN container_positions p ON p.container_id=c.id AND p.is_current
 JOIN yard_slots s ON s.id=p.slot_id JOIN yard_blocks bl ON bl.id=s.block_id
 WHERE upper(b.booking_code)=upper(trim(p_booking)) AND upper(c.container_no)=upper(trim(p_number))
 AND b.booking_type::text='pickup' AND b.status::text NOT IN ('canceled','rejected','expired')
$$;

CREATE OR REPLACE FUNCTION pickup_location_json(p_booking text,p_number text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE x record; n integer;
BEGIN
 SELECT count(*) INTO n FROM pickup_actual_position(p_booking,p_number);
 IF n<>1 THEN RETURN NULL; END IF;
 SELECT * INTO x FROM pickup_actual_position(p_booking,p_number);
 RETURN jsonb_build_object('block',x.block,'blockCode',x.block,'bay',x.bay,'row',x.row_no,'tier',x.tier,
 'coordinate',x.location,'slotCode',x.location,'posCode',x.location,'fullLocation',x.location,'slotName',x.location,
 'status','occupied','isPendingPlacement',false,'locationSource','container_position','physicalPositionId',x.position_id);
END $$;

CREATE OR REPLACE FUNCTION guard_pickup_request_location() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE x jsonb;
BEGIN
 -- Issued inspections and completed exchanges retain their historical location.
 IF NEW.flow_step>=4 OR NEW.status IN ('COMPLETED','CANCELLED','CANCELLED_EDO_HELD') THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM bookings WHERE upper(booking_code)=upper(NEW.booking_code) AND booking_type::text='pickup') THEN
   x:=pickup_location_json(NEW.booking_code,NEW.container_id);
   IF x IS NULL THEN RAISE EXCEPTION 'Không xác định duy nhất vị trí thực tế của đúng lượt Pickup; cần đối soát trước khi tác nghiệp.' USING ERRCODE='23514'; END IF;
   NEW.yard_block:=x->>'block'; NEW.yard_bay:=lpad(x->>'bay',2,'0'); NEW.yard_row:=lpad(x->>'row',2,'0'); NEW.yard_tier:=x->>'tier'; NEW.yard_slot:=x->>'coordinate';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_pickup_request_location ON yard_gate_out_requests;
CREATE TRIGGER trg_pickup_request_location BEFORE INSERT OR UPDATE OF yard_block,yard_bay,yard_row,yard_tier,yard_slot,booking_code,container_id
 ON yard_gate_out_requests FOR EACH ROW EXECUTE FUNCTION guard_pickup_request_location();

-- Patch only containers matched to an exact active pickup in this manifest.
CREATE OR REPLACE FUNCTION apply_pickup_location_map(node jsonb,locations jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE result jsonb; k text; value jsonb; identity text; loc jsonb;
BEGIN
 IF jsonb_typeof(node)='array' THEN
   SELECT COALESCE(jsonb_agg(apply_pickup_location_map(e,locations) ORDER BY ord),'[]'::jsonb) INTO result FROM jsonb_array_elements(node) WITH ORDINALITY a(e,ord); RETURN result;
 END IF;
 IF jsonb_typeof(node)<>'object' THEN RETURN node; END IF;
 result:='{}'::jsonb;
 FOR k,value IN SELECT * FROM jsonb_each(node) LOOP
   -- Documents/history are not operational location projections.
   IF k IN ('history','documents','eportDocuments','transportDocuments','plannedYardSlot','plannedAutoYardSlot') THEN result:=result||jsonb_build_object(k,value);
   ELSE result:=result||jsonb_build_object(k,apply_pickup_location_map(value,locations)); END IF;
 END LOOP;
 identity:=upper(trim(COALESCE(node->>'containerNumber',node->>'containerNo',node->>'containerId','')));
 loc:=locations->identity;
 IF loc IS NOT NULL THEN
   IF node ? 'yardSlot' AND node->>'yardSlot' IS DISTINCT FROM loc->>'coordinate' AND NOT node ? 'plannedYardSlot' THEN
     result:=result||jsonb_build_object('plannedYardSlot',node->'yardSlot','plannedAutoYardSlot',node->'autoYardSlot');
   END IF;
   result:=result||jsonb_build_object('yardSlot',loc->>'coordinate','yardLocationSource','container_position');
   FOR k IN SELECT unnest(ARRAY['reservedSlot','allocatedSlot','position','resolvedSlot']) LOOP
     IF node ? k THEN result:=result||jsonb_build_object(k,loc->>'coordinate'); END IF;
   END LOOP;
   result:=result||jsonb_build_object('autoYardSlot',COALESCE(node->'autoYardSlot','{}'::jsonb)||loc);
 END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION canonical_pickup_manifest(payload jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE g jsonb; loc jsonb; locations jsonb:='{}'::jsonb; number text;
BEGIN
 IF upper(COALESCE(payload->>'direction','')) NOT IN ('IMPORT','NHẬP KHẨU') THEN RETURN payload; END IF;
 FOR g IN SELECT * FROM jsonb_array_elements(COALESCE(payload->'generatedBookings','[]'::jsonb)) LOOP
   number:=upper(trim(COALESCE(g->>'containerNumber',g->>'containerNo',g->>'containerId','')));
   loc:=pickup_location_json(COALESCE(g->>'id',g->>'bookingCode'),number);
   IF loc IS NOT NULL THEN locations:=locations||jsonb_build_object(number,loc); END IF;
 END LOOP;
 IF locations='{}'::jsonb THEN RETURN payload; END IF;
 RETURN apply_pickup_location_map(payload,locations);
END $$;
CREATE OR REPLACE FUNCTION guard_pickup_manifest_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.payload:=canonical_pickup_manifest(NEW.payload);
 IF TG_OP='UPDATE' AND NEW.payload IS DISTINCT FROM OLD.payload AND NEW.revision=OLD.revision THEN NEW.revision:=OLD.revision+1; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_pickup_manifest_location ON shipping_manifests;
CREATE TRIGGER trg_pickup_manifest_location BEFORE INSERT OR UPDATE OF payload ON shipping_manifests
 FOR EACH ROW EXECUTE FUNCTION guard_pickup_manifest_location();

CREATE OR REPLACE FUNCTION refresh_pickup_location(p_container uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; loc jsonb;
BEGIN
 FOR r IN SELECT b.booking_code,b.id,c.container_no FROM bookings b JOIN booking_containers bc ON bc.booking_id=b.id
 JOIN containers c ON c.id=bc.container_id JOIN container_visits v ON v.id=bc.container_visit_id AND v.visit_status='active'
 WHERE c.id=p_container AND b.booking_type::text='pickup' AND b.status::text NOT IN ('completed','canceled','rejected','expired') ORDER BY b.id LOOP
   loc:=pickup_location_json(r.booking_code,r.container_no); IF loc IS NULL THEN CONTINUE; END IF;
   UPDATE yard_gate_out_requests SET yard_slot=loc->>'coordinate',updated_at=now()
     WHERE booking_code=r.booking_code AND upper(container_id)=upper(r.container_no) AND flow_step<4
     AND status NOT IN ('COMPLETED','CANCELLED','CANCELLED_EDO_HELD') AND yard_slot IS DISTINCT FROM loc->>'coordinate';
   UPDATE bookings SET description=loc->>'coordinate',updated_at=now() WHERE id=r.id AND description IS DISTINCT FROM loc->>'coordinate';
   UPDATE transport_trips SET yard_block=loc->>'block',yard_slot=loc->>'coordinate',yard_instructions=NULL,updated_at=now()
     WHERE booking_id=r.id AND status NOT IN ('Completed','Cancelled','Vehicle Returned','Gate Out Completed')
     AND (yard_slot IS DISTINCT FROM loc->>'coordinate' OR yard_block IS DISTINCT FROM loc->>'block');
   UPDATE shipping_manifests SET payload=payload WHERE payload->'generatedBookings' @> jsonb_build_array(jsonb_build_object('id',r.booking_code))
     AND payload IS DISTINCT FROM canonical_pickup_manifest(payload);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION refresh_linked_pickup_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM refresh_pickup_location(NEW.container_id); RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_refresh_pickup_position ON container_positions;
CREATE TRIGGER trg_refresh_pickup_position AFTER INSERT OR UPDATE OF is_current,slot_id ON container_positions
 FOR EACH ROW WHEN (NEW.is_current) EXECUTE FUNCTION refresh_linked_pickup_location();
DROP TRIGGER IF EXISTS trg_refresh_pickup_booking ON booking_containers;
CREATE TRIGGER trg_refresh_pickup_booking AFTER INSERT OR UPDATE OF container_visit_id ON booking_containers
 FOR EACH ROW EXECUTE FUNCTION refresh_linked_pickup_location();

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_097','Canonical physical pickup locations for requests, manifests and active trips') ON CONFLICT DO NOTHING;
COMMIT;
