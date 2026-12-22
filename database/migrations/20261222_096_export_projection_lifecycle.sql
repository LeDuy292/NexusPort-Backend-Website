BEGIN;
-- An issued receipt may be inserted directly or issued from a draft. A task
-- may be imported as completed or completed by an update. Cover both paths.
DROP TRIGGER IF EXISTS trg_completed_dropoff_position ON yard_tasks;
CREATE TRIGGER trg_completed_dropoff_position AFTER INSERT OR UPDATE OF "Status" ON yard_tasks
 FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();
DROP TRIGGER IF EXISTS trg_issued_dropoff_position ON eir_transactions;
CREATE TRIGGER trg_issued_dropoff_position AFTER INSERT OR UPDATE OF eir_status ON eir_transactions
 FOR EACH ROW EXECUTE FUNCTION project_completed_dropoff_position();

-- A valid decision can arrive while the port/export booking is not yet eligible.
-- Re-evaluate on the business transition, never from a read or a version update.
CREATE OR REPLACE FUNCTION project_export_booking_eligibility() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE linked record;
BEGIN
 IF NEW.port_status='Accepted' AND NEW.status IN ('ContainersDeclared','GateIn') THEN
   FOR linked IN SELECT a.export_container_id,a.gate_booking_id FROM export_transport_links a
   JOIN export_booking_containers e ON e.id=a.export_container_id
   WHERE e.export_booking_id=NEW.id AND e.active AND e.status IN ('Expected','GateIn')
   ORDER BY a.export_container_id LOOP
     PERFORM sync_export_customs_verification(linked.export_container_id);
     PERFORM record_linked_export_receipt(linked.gate_booking_id);
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_export_booking_eligibility ON export_bookings;
CREATE TRIGGER trg_export_booking_eligibility AFTER UPDATE OF status,port_status ON export_bookings
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.port_status IS DISTINCT FROM NEW.port_status)
 EXECUTE FUNCTION project_export_booking_eligibility();

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_096','Cover inserted completed tasks, draft receipt issuance and deferred booking eligibility') ON CONFLICT DO NOTHING;
COMMIT;
