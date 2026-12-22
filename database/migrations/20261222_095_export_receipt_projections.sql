BEGIN;

-- Approval is owned by ePort. Retain its provenance separately from transport
-- completion, which must never grant customs clearance.
CREATE TABLE IF NOT EXISTS export_customs_verification_links (
 export_container_id uuid PRIMARY KEY REFERENCES export_booking_containers(id),
 verification_id uuid NOT NULL REFERENCES eport_customs_verifications(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION sync_export_customs_verification(p_export uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE evidence record; target record; granted boolean;
BEGIN
 SELECT e.id,e.export_booking_id,e.customs_cleared,b.voyage_id INTO target
 FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
 JOIN export_voyages v ON v.id=b.voyage_id
 WHERE e.id=p_export AND e.active AND e.status IN ('Expected','GateIn')
 AND b.port_status='Accepted' AND b.status IN ('ContainersDeclared','GateIn')
 AND v.departed_at IS NULL AND v.status<>'Departed' FOR UPDATE OF b,e;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT cv.* INTO evidence FROM export_transport_links a
 JOIN eport_service_registrations r ON r.id=a.registration_id
 JOIN eport_customs_verifications cv ON cv.draft_id=r.draft_id AND cv.flow='EXPORT'
 JOIN bookings g ON g.id=a.gate_booking_id AND g.carrier_id=r.carrier_id
 JOIN booking_containers bc ON bc.booking_id=g.id AND bc.container_visit_id=a.container_visit_id
 JOIN export_booking_containers e ON e.id=a.export_container_id AND e.container_id=bc.container_id
 JOIN export_bookings b ON b.id=e.export_booking_id AND b.carrier_id=g.carrier_id
 WHERE a.export_container_id=p_export
 AND COALESCE(NULLIF(r.snapshot#>>'{content,source,bookingId}',''),r.snapshot#>>'{sourceSnapshot,id}')=b.id::text
 ORDER BY cv.verified_at DESC NULLS LAST,cv.id LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 -- A rescan or OCR verdict is not a new customs decision.
 IF evidence.customs_status NOT IN ('CUSTOMS_APPROVED','CUSTOMS_REJECTED') THEN RETURN; END IF;
 granted:=evidence.customs_status='CUSTOMS_APPROVED' AND upper(COALESCE(evidence.clearance_status,''))='CLEARED'
   AND evidence.verified_by IS NOT NULL AND evidence.verified_at IS NOT NULL;
 IF NOT granted AND NOT EXISTS(SELECT 1 FROM export_customs_verification_links WHERE export_container_id=p_export) THEN RETURN; END IF;
 INSERT INTO export_customs_verification_links(export_container_id,verification_id)
 VALUES(p_export,evidence.id) ON CONFLICT(export_container_id) DO UPDATE SET verification_id=EXCLUDED.verification_id,updated_at=now();
 IF target.customs_cleared IS NOT DISTINCT FROM granted THEN RETURN; END IF;
 UPDATE export_booking_containers SET customs_cleared=granted WHERE id=p_export;
 UPDATE export_bookings SET version=version+1,updated_at=now() WHERE id=target.export_booking_id;
 UPDATE terminal_vessel_calls SET version=version+1 WHERE call_key='export:'||target.voyage_id::text;
 INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description)
 VALUES(gen_random_uuid(),target.export_booking_id,target.voyage_id,'CustomsVerificationSynced',evidence.verified_by,
   'Đồng bộ quyết định hải quan ePort '||evidence.id||' cho container xuất '||p_export||': customs_cleared='||granted||'.');
 INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
 SELECT gen_random_uuid(),b.id,b.voyage_id,b.version,'CustomsVerificationSynced',
   jsonb_build_object('exportContainerId',p_export,'verificationId',evidence.id,'customsCleared',granted),now()
 FROM export_bookings b WHERE b.id=target.export_booking_id;
END $$;

CREATE OR REPLACE FUNCTION project_export_customs_decision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE linked record;
BEGIN
 FOR linked IN SELECT DISTINCT a.export_container_id FROM export_transport_links a
 JOIN eport_service_registrations r ON r.id=a.registration_id WHERE r.draft_id=NEW.draft_id LOOP
   PERFORM sync_export_customs_verification(linked.export_container_id);
 END LOOP;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_export_customs_decision ON eport_customs_verifications;
CREATE TRIGGER trg_export_customs_decision AFTER INSERT OR UPDATE OF customs_status,clearance_status,verified_by,verified_at
 ON eport_customs_verifications FOR EACH ROW EXECUTE FUNCTION project_export_customs_decision();

CREATE OR REPLACE FUNCTION project_linked_export_customs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM sync_export_customs_verification(NEW.export_container_id);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_linked_export_customs ON export_transport_links;
CREATE TRIGGER trg_linked_export_customs AFTER INSERT ON export_transport_links
 FOR EACH ROW EXECUTE FUNCTION project_linked_export_customs();

-- Publish only after both the completed Unload task and its exact issued EIR
-- exist, regardless of their arrival order. Reuse the occupancy/visit guards.
CREATE OR REPLACE FUNCTION project_completed_dropoff_position() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE booking uuid; number text; visit uuid;
BEGIN
 IF TG_TABLE_NAME='yard_tasks' THEN
   IF NEW."Status"<>'Completed' OR NEW."OperationType"<>'Unload' OR NEW."IsDeleted" THEN RETURN NEW; END IF;
   booking:=NEW.booking_id; visit:=NEW.container_visit_id; number:=NEW."ContainerNo";
 ELSE
   IF NEW.eir_status<>'issued' OR NEW.source_system<>'yard_inspection' THEN RETURN NEW; END IF;
   SELECT b.id,c.container_no,bc.container_visit_id INTO booking,number,visit
   FROM bookings b JOIN booking_containers bc ON bc.booking_id=b.id JOIN containers c ON c.id=bc.container_id
   WHERE b.id::text=NEW.raw_payload->>'sourceBookingId' AND bc.container_visit_id=NEW.container_visit_id
     AND bc.declaration_id=NEW.declaration_id AND b.booking_type::text='dropoff';
 END IF;
 IF booking IS NULL OR visit IS NULL THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM yard_tasks t WHERE t.booking_id=booking AND t.container_visit_id=visit
   AND t."Status"='Completed' AND t."OperationType"='Unload' AND NOT t."IsDeleted")
 AND EXISTS(SELECT 1 FROM eir_transactions e WHERE e.container_visit_id=visit AND e.eir_status='issued'
   AND e.source_system='yard_inspection' AND e.raw_payload->>'sourceBookingId'=booking::text) THEN
   PERFORM complete_dropoff_yard_position(booking,number,NULL);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_completed_dropoff_position ON yard_tasks;
CREATE TRIGGER trg_completed_dropoff_position AFTER UPDATE OF "Status" ON yard_tasks
 FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();
DROP TRIGGER IF EXISTS trg_issued_dropoff_position ON eir_transactions;
CREATE TRIGGER trg_issued_dropoff_position AFTER INSERT ON eir_transactions
 FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_095','Project confirmed dropoff positions and exact linked ePort customs decisions') ON CONFLICT DO NOTHING;
COMMIT;
