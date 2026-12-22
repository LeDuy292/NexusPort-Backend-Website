BEGIN;

-- Keep the transport declaration and the shipping declaration immutable. The
-- explicit link records which physical receipt fulfils the export occurrence.
CREATE OR REPLACE FUNCTION reconcile_export_intake(p_export uuid, p_actor uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE e export_booking_containers; b export_bookings; receipt record; matches integer;
BEGIN
 SELECT * INTO b FROM export_bookings WHERE id=(SELECT export_booking_id FROM export_booking_containers WHERE id=p_export) FOR UPDATE;
 SELECT * INTO e FROM export_booking_containers WHERE id=p_export FOR UPDATE;
 IF e.id IS NULL OR NOT e.active OR e.status NOT IN ('Expected','GateIn') OR b.port_status<>'Accepted'
    OR b.status NOT IN ('ContainersDeclared','GateIn')
    OR EXISTS(SELECT 1 FROM export_voyages WHERE id=b.voyage_id AND (departed_at IS NOT NULL OR status='Departed')) THEN
   RAISE EXCEPTION 'Hồ sơ xuất không còn cho phép đồng bộ tiếp nhận.' USING ERRCODE='23514';
 END IF;
 PERFORM id FROM containers WHERE id=e.container_id FOR UPDATE;
 PERFORM id FROM container_visits WHERE container_id=e.container_id AND visit_status='active' FOR UPDATE;
 -- Only a completed physical Gate In, exact active stay and matching cargo
 -- snapshot can be reconciled. A reservation or container master status alone
 -- is never sufficient. Ambiguous matches require separate investigation.
 SELECT count(*) INTO matches FROM (
   SELECT bc.booking_id,bc.container_visit_id
   FROM booking_containers bc JOIN bookings g ON g.id=bc.booking_id
   JOIN container_visits cv ON cv.id=bc.container_visit_id AND cv.container_id=bc.container_id
   JOIN container_declarations d ON d.id=bc.declaration_id AND d.container_id=bc.container_id
   JOIN containers physical ON physical.id=bc.container_id
   WHERE bc.container_id=e.container_id AND g.booking_type::text='dropoff'
     AND g.status::text NOT IN ('canceled','rejected','expired')
     AND physical.status::text='in_yard' AND cv.visit_status='active'
     AND cv.declaration_id=bc.declaration_id AND d.load_status::text='full'
     AND upper(trim(d.seal_number))=upper(trim(e.seal_number)) AND d.gross_weight_kg=e.vgm_kg
     AND d.cargo_type=e.cargo_type
     AND NOT EXISTS(SELECT 1 FROM export_gate_links l WHERE l.gate_booking_id=bc.booking_id AND l.export_container_id<>e.id)
     AND EXISTS(SELECT 1 FROM gate_transactions t WHERE t.booking_id=bc.booking_id AND t.gate_type='gate_in'
       AND t.status='completed' AND t.completed_at>=b.created_at AND t.completed_at<=now()
       AND upper(trim(t.container_number))=upper(trim(e.container_no))
       AND (NULLIF(trim(t.actual_seal_number),'') IS NULL OR upper(trim(t.actual_seal_number))=upper(trim(e.seal_number))))
 ) candidate;
 IF matches<>1 THEN
   RAISE EXCEPTION 'Không tìm thấy duy nhất một lượt Gate In thực tế khớp container, seal, VGM và khai báo đang lưu bãi. Cần đối soát lượt tiếp nhận.' USING ERRCODE='23514';
 END IF;
 SELECT bc.booking_id,bc.container_visit_id,min(t.completed_at) AS gate_in_at INTO receipt
 FROM booking_containers bc JOIN container_visits cv ON cv.id=bc.container_visit_id AND cv.container_id=bc.container_id
 JOIN container_declarations d ON d.id=bc.declaration_id
 JOIN bookings g ON g.id=bc.booking_id
 JOIN gate_transactions t ON t.booking_id=bc.booking_id AND t.gate_type='gate_in' AND t.status='completed'
 WHERE bc.container_id=e.container_id AND cv.visit_status='active' AND cv.declaration_id=bc.declaration_id
   AND g.booking_type::text='dropoff' AND g.status::text NOT IN ('canceled','rejected','expired')
   AND d.load_status::text='full' AND d.cargo_type=e.cargo_type
   AND upper(trim(d.seal_number))=upper(trim(e.seal_number)) AND d.gross_weight_kg=e.vgm_kg
   AND t.completed_at>=b.created_at AND t.completed_at<=now()
   AND upper(trim(t.container_number))=upper(trim(e.container_no))
   AND (NULLIF(trim(t.actual_seal_number),'') IS NULL OR upper(trim(t.actual_seal_number))=upper(trim(e.seal_number)))
   AND NOT EXISTS(SELECT 1 FROM export_gate_links l WHERE l.gate_booking_id=bc.booking_id AND l.export_container_id<>e.id)
 GROUP BY bc.booking_id,bc.container_visit_id;
 IF EXISTS(SELECT 1 FROM export_gate_links WHERE export_container_id=e.id AND gate_booking_id<>receipt.booking_id) THEN
   RAISE EXCEPTION 'Hồ sơ xuất đã liên kết lượt tiếp nhận khác. Cần đối soát thủ công.' USING ERRCODE='23514';
 END IF;
 INSERT INTO export_gate_links(gate_booking_id,export_booking_id,export_container_id)
 VALUES(receipt.booking_id,b.id,e.id) ON CONFLICT(gate_booking_id) DO NOTHING;
 IF e.status='GateIn' AND e.gate_in_at=receipt.gate_in_at THEN RETURN; END IF;
 UPDATE export_booking_containers SET status='GateIn',gate_in_at=receipt.gate_in_at WHERE id=e.id;
 UPDATE export_bookings SET status='GateIn',version=version+1,updated_at=now() WHERE id=b.id RETURNING * INTO b;
 INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description)
 VALUES(gen_random_uuid(),b.id,b.voyage_id,'IntakeReconciled',p_actor,
   'Đối soát tiếp nhận ' || e.container_no || ': booking ' || receipt.booking_id || ', lượt bãi ' || receipt.container_visit_id || '. Giữ nguyên kết quả hải quan và vị trí thực tế.');
 INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
 VALUES(gen_random_uuid(),b.id,b.voyage_id,b.version,'IntakeReconciled',jsonb_build_object(
   'exportContainerId',e.id,'gateBookingId',receipt.booking_id,'visitId',receipt.container_visit_id,'occurredAt',receipt.gate_in_at,'actorId',p_actor),now());
END $$;

-- Resolve exact declarations immediately before the existing gate guard. Doing
-- this at passage time preserves callers that explicitly insert their own link
-- after creating booking_containers.
CREATE OR REPLACE FUNCTION link_export_intake_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE candidate record;
BEGIN
 IF NEW.gate_type<>'gate_in' OR NEW.status<>'completed' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM export_gate_links WHERE gate_booking_id=NEW.booking_id) THEN RETURN NEW; END IF;
 SELECT e.id,e.export_booking_id INTO candidate
 FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
 JOIN booking_containers bc ON bc.container_id=e.container_id AND bc.declaration_id=e.declaration_id
 JOIN bookings g ON g.id=bc.booking_id
 WHERE bc.booking_id=NEW.booking_id AND upper(trim(e.container_no))=upper(trim(NEW.container_number))
   AND e.active AND e.status='Expected' AND b.port_status='Accepted'
   AND b.status IN ('ContainersDeclared','GateIn') AND g.booking_type::text='dropoff'
   AND g.carrier_id=b.carrier_id;
 IF FOUND THEN
   INSERT INTO export_gate_links(gate_booking_id,export_booking_id,export_container_id)
   VALUES(NEW.booking_id,candidate.export_booking_id,candidate.id) ON CONFLICT(gate_booking_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_a_link_export_intake_booking ON gate_transactions;
CREATE TRIGGER trg_a_link_export_intake_booking BEFORE INSERT OR UPDATE ON gate_transactions
 FOR EACH ROW EXECUTE FUNCTION link_export_intake_booking();

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_091','Audited export intake reconciliation and exact declaration gate links') ON CONFLICT(version) DO NOTHING;
COMMIT;
