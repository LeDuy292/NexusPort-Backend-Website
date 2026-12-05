BEGIN;

-- When a pickup booking completes Gate-Out, reset container back to initial state
-- while preserving left_at for historical order completion checks.
CREATE OR REPLACE FUNCTION yard_finish_pickup() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v record;
BEGIN
 IF NEW.gate_type::text='gate_out' AND NEW.status::text='completed'
 AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
  FOR v IN SELECT bc.container_visit_id,bc.container_id FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
   WHERE b.id=NEW.booking_id AND yard_booking_direction(b.id,bc.container_id)='pickup' AND b.status::text IN ('checked_in','completed') LOOP
   IF v.container_visit_id IS NULL THEN RAISE EXCEPTION 'Pickup chưa liên kết lượt bãi.' USING ERRCODE='23514'; END IF;
   UPDATE container_visits SET visit_status='completed',completed_at=COALESCE(NEW.completed_at,NEW.checked_at,now()) WHERE id=v.container_visit_id AND visit_status='active';
   IF NOT FOUND THEN RAISE EXCEPTION 'Không có lượt lưu bãi đang hoạt động để lấy ra.' USING ERRCODE='23514'; END IF;
   UPDATE containers
      SET status='expected'::container_status,
          seal_no=NULL,
          gross_weight_kg=NULL,
          arrived_at=NULL,
          left_at=COALESCE(NEW.completed_at,NEW.checked_at,now()),
          updated_at=now()
    WHERE id=v.container_id;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;

INSERT INTO nexusport_schema_versions(version, description)
VALUES('20261205_055', 'Reset container status, seal, weight, arrived_at to initial state on completed pickup gate_out while keeping left_at')
ON CONFLICT(version) DO NOTHING;

COMMIT;
