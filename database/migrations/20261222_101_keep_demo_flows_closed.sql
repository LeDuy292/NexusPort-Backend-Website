BEGIN;
CREATE OR REPLACE FUNCTION keep_retired_demo_flow_closed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='bookings' THEN
   IF NEW.status::text IN ('pending','approved','ready','checked_in') AND EXISTS(
     SELECT 1 FROM booking_containers bc JOIN yard_demo_container_policy p ON p.container_id=bc.container_id WHERE bc.booking_id=NEW.id) THEN
     NEW.status:='canceled'::booking_status; NEW.trip_status:='Cancelled';
   END IF;
 ELSIF TG_TABLE_NAME='transport_trips' THEN
   IF NEW.status NOT IN ('Completed','Cancelled','Vehicle Returned','Gate Out Completed') AND EXISTS(
     SELECT 1 FROM containers c JOIN yard_demo_container_policy p ON p.container_id=c.id WHERE upper(c.container_no)=upper(NEW.container_no)) THEN
     NEW.status:='Cancelled';
   END IF;
 ELSE
   IF NEW.status NOT IN ('DRAFT','CANCELLED','REJECTED') AND EXISTS(
     SELECT 1 FROM eport_service_registrations r WHERE r.draft_id=NEW.draft_id AND EXISTS(
       SELECT 1 FROM containers c JOIN yard_demo_container_policy p ON p.container_id=c.id WHERE r.snapshot::text LIKE '%'||c.container_no||'%')) THEN
     NEW.status:='CANCELLED';
   END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_zz_retired_booking_closed ON bookings;
CREATE TRIGGER trg_zz_retired_booking_closed BEFORE INSERT OR UPDATE OF status ON bookings FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
DROP TRIGGER IF EXISTS trg_zz_retired_trip_closed ON transport_trips;
CREATE TRIGGER trg_zz_retired_trip_closed BEFORE INSERT OR UPDATE OF status ON transport_trips FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
DROP TRIGGER IF EXISTS trg_zz_retired_eport_closed ON eport_service_order_states;
CREATE TRIGGER trg_zz_retired_eport_closed BEFORE INSERT OR UPDATE OF status ON eport_service_order_states FOR EACH ROW EXECUTE FUNCTION keep_retired_demo_flow_closed();
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_101','Keep retired demo bookings, trips and service orders closed when legacy synchronization replays') ON CONFLICT DO NOTHING;
COMMIT;
