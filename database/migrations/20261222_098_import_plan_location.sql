BEGIN;
CREATE OR REPLACE FUNCTION pickup_location_json(p_booking text,p_number text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE x record; n integer;
BEGIN
 SELECT count(*) INTO n FROM pickup_actual_position(p_booking,p_number); IF n<>1 THEN RETURN NULL; END IF;
 SELECT * INTO x FROM pickup_actual_position(p_booking,p_number);
 RETURN jsonb_build_object('block',x.block,'blockCode',x.block,'bay',x.bay,'row',x.row_no,'tier',x.tier,
 'bayCode',lpad(x.bay::text,2,'0'),'rowCode',lpad(x.row_no::text,2,'0'),'tierCode',x.tier::text,
 'coordinate',x.location,'slotCode',x.location,'posCode',x.location,'fullLocation',x.location,'slotName',x.location,'slotId',x.slot_id,
 'posId',x.block||'-B'||lpad(x.bay::text,2,'0')||'-R'||x.row_no||'-T'||x.tier,
 'status','occupied','isPendingPlacement',false,'locationSource','container_position','physicalPositionId',x.position_id);
END $$;

-- The import manifest picker accepts equipment already in this yard. Before a
-- pickup exists, project a location only with one current position and one active
-- stay. Once a booking exists, its exact visit is mandatory (no fallback).
CREATE OR REPLACE FUNCTION unbooked_import_location(p_booking text,p_number text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE x record; n integer; location text;
BEGIN
 IF EXISTS(SELECT 1 FROM bookings WHERE upper(booking_code)=upper(p_booking)) THEN RETURN NULL; END IF;
 SELECT count(*) INTO n FROM containers c JOIN container_positions p ON p.container_id=c.id AND p.is_current
 JOIN container_visits v ON v.container_id=c.id AND v.visit_status='active'
 WHERE upper(c.container_no)=upper(p_number) AND c.status::text='in_yard';
 IF n<>1 THEN RETURN NULL; END IF;
 SELECT p.id,p.slot_id,bl.code,s.bay,s.row_no,s.tier INTO x FROM containers c
 JOIN container_positions p ON p.container_id=c.id AND p.is_current JOIN yard_slots s ON s.id=p.slot_id JOIN yard_blocks bl ON bl.id=s.block_id
 WHERE upper(c.container_no)=upper(p_number) AND c.status::text='in_yard';
 location:=concat_ws('.',x.code,lpad(x.bay::text,2,'0'),lpad(x.row_no::text,2,'0'),x.tier);
 RETURN jsonb_build_object('block',x.code,'blockCode',x.code,'bay',x.bay,'row',x.row_no,'tier',x.tier,
 'bayCode',lpad(x.bay::text,2,'0'),'rowCode',lpad(x.row_no::text,2,'0'),'tierCode',x.tier::text,
 'coordinate',location,'slotCode',location,'posCode',location,'fullLocation',location,'slotName',location,'slotId',x.slot_id,
 'posId',x.code||'-B'||lpad(x.bay::text,2,'0')||'-R'||x.row_no||'-T'||x.tier,
 'status','occupied','isPendingPlacement',false,'locationSource','container_position','physicalPositionId',x.id);
END $$;

CREATE OR REPLACE FUNCTION canonical_pickup_manifest(payload jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE g jsonb; loc jsonb; locations jsonb:='{}'::jsonb; number text; code text;
BEGIN
 IF upper(COALESCE(payload->>'direction','')) NOT IN ('IMPORT','NHẬP KHẨU') THEN RETURN payload; END IF;
 FOR g IN SELECT * FROM jsonb_array_elements(COALESCE(payload->'generatedBookings','[]'::jsonb)) LOOP
   number:=upper(trim(COALESCE(g->>'containerNumber',g->>'containerNo',g->>'containerId','')));
   code:=COALESCE(g->>'id',g->>'bookingCode');
   loc:=pickup_location_json(code,number);
   IF loc IS NULL AND lower(COALESCE(g->>'operation',''))='pickup' THEN loc:=unbooked_import_location(code,number); END IF;
   IF loc IS NOT NULL THEN locations:=locations||jsonb_build_object(number,loc); END IF;
 END LOOP;
 IF locations='{}'::jsonb THEN RETURN payload; END IF;
 RETURN apply_pickup_location_map(payload,locations);
END $$;
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_098','Complete location identifiers and canonical existing-yard import planning before pickup creation') ON CONFLICT DO NOTHING;
COMMIT;
