BEGIN;

-- Gate Out ends the port journey. Vehicle return outside the port is not tracked.
CREATE OR REPLACE FUNCTION sync_trip_on_gate_passage() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record; target text; note text; passage_at timestamptz;
BEGIN
  IF NEW.booking_id IS NULL OR NEW.status IS DISTINCT FROM 'completed' THEN RETURN NEW; END IF;
  passage_at := COALESCE(NEW.completed_at, NEW.checked_at, now());
  IF NEW.gate_type = 'gate_in' THEN
    target := 'Gate In'; note := 'Cổng ghi nhận xe đã qua cổng vào';
  ELSIF NEW.gate_type = 'gate_out' THEN
    target := 'Completed'; note := 'Chuyến hoàn thành khi xe qua cổng ra';
  ELSE
    RETURN NEW;
  END IF;
  FOR r IN
    SELECT id, status, driver_id FROM transport_trips
     WHERE booking_id = NEW.booking_id
       AND ((target = 'Gate In' AND status IN ('Assigned', 'Acknowledged', 'Vehicle Picked Up', 'Container Picked Up'))
         OR (target = 'Completed' AND status NOT IN ('Completed', 'Cancelled')))
     FOR UPDATE
  LOOP
    UPDATE transport_trips
       SET status = target,
           gate_in_at = CASE WHEN target = 'Gate In' THEN COALESCE(gate_in_at, passage_at) ELSE gate_in_at END,
           gate_out_at = CASE WHEN target = 'Completed' THEN COALESCE(gate_out_at, passage_at) ELSE gate_out_at END,
           completed_at = CASE WHEN target = 'Completed' THEN COALESCE(gate_out_at, passage_at) ELSE completed_at END,
           updated_at = now()
     WHERE id = r.id;
    INSERT INTO transport_trip_history (id, trip_id, from_status, to_status, changed_by, note, changed_at)
    VALUES (gen_random_uuid(), r.id, r.status, target, r.driver_id, note, passage_at);
  END LOOP;
  RETURN NEW;
END $$;

-- Close legacy post-exit states without requiring another driver action.
-- Retain the original passage timestamps and all previous history entries.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id, status, driver_id FROM transport_trips
    WHERE status IN ('Gate Out Completed', 'Vehicle Returned') FOR UPDATE
  LOOP
    UPDATE transport_trips
       SET status = 'Completed', completed_at = COALESCE(gate_out_at, completed_at, updated_at), updated_at = now()
     WHERE id = r.id;
    INSERT INTO transport_trip_history (id, trip_id, from_status, to_status, changed_by, note, changed_at)
    VALUES (gen_random_uuid(), r.id, r.status, 'Completed', r.driver_id,
      'Chốt chuyến đã ra cổng theo phạm vi quản lý trong cảng; bỏ bước trả xe', now());
  END LOOP;
END $$;

INSERT INTO nexusport_schema_versions(version, description)
VALUES ('20261206_085', 'Complete port trips at Gate Out; remove post-exit vehicle return')
ON CONFLICT DO NOTHING;
COMMIT;
