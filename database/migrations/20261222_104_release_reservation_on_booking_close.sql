BEGIN;

-- Booking bị hủy / hết hạn / từ chối mà container CHƯA vào bãi (chưa qua cổng, chưa có vị trí ô thật):
-- trả lại các ô đang giữ trước cho container đó, để ô không bị khóa mãi.
-- Container đã nằm trong bãi (có vị trí hiện tại) giữ nguyên ô (xem 20261222_103).
-- Không trả ô nếu container còn booking khác đang hoạt động.
CREATE OR REPLACE FUNCTION release_reservations_on_booking_close() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status::text NOT IN ('canceled', 'rejected', 'expired')
     OR OLD.status::text IN ('canceled', 'rejected', 'expired', 'completed') THEN
    RETURN NEW;
  END IF;

  WITH waiting AS (
    SELECT c.id, upper(c.container_no) AS no
      FROM booking_containers bc JOIN containers c ON c.id = bc.container_id
     WHERE bc.booking_id = NEW.id
       AND NOT EXISTS (SELECT 1 FROM container_positions p WHERE p.container_id = c.id AND p.is_current)
       AND NOT EXISTS (SELECT 1 FROM booking_containers bc2 JOIN bookings b2 ON b2.id = bc2.booking_id
                        WHERE bc2.container_id = c.id AND b2.id <> NEW.id
                          AND b2.status::text IN ('pending', 'approved', 'ready', 'checked_in'))
  ), released_slots AS (
    UPDATE yard_slot_reservations r SET reserved_to = now()
      FROM waiting w WHERE r.container_id = w.id AND r.reserved_to IS NULL
    RETURNING r.id
  )
  DELETE FROM persistent_yard_reservations r
   WHERE lower(COALESCE(r.status, '')) = 'reserved'
     AND (upper(r.container_no) IN (SELECT no FROM waiting)
          OR (upper(COALESCE(r.booking_code, '')) = upper(NEW.booking_code)
              AND NOT EXISTS (SELECT 1 FROM containers c JOIN container_positions p ON p.container_id = c.id AND p.is_current
                               WHERE upper(c.container_no) = upper(r.container_no))
              AND NOT EXISTS (SELECT 1 FROM containers c JOIN booking_containers bc2 ON bc2.container_id = c.id
                               JOIN bookings b2 ON b2.id = bc2.booking_id
                               WHERE upper(c.container_no) = upper(r.container_no) AND b2.id <> NEW.id
                                 AND b2.status::text IN ('pending', 'approved', 'ready', 'checked_in'))));

  -- Yêu cầu cấp điện cont lạnh còn chờ của container chưa vào bãi cũng hết ý nghĩa
  UPDATE reefer_power_requests SET status = 'CANCELLED', cancelled_reason = 'Booking đã hủy trước khi container vào bãi', updated_at = now()
   WHERE booking_id = NEW.id AND status = 'PENDING_ASSIGNMENT'
     AND NOT EXISTS (SELECT 1 FROM container_positions p WHERE p.container_id = reefer_power_requests.container_id AND p.is_current);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Không để việc dọn chỗ giữ làm hỏng thao tác hủy booking
  RAISE WARNING 'release_reservations_on_booking_close %: %', NEW.booking_code, SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_release_reservations_on_booking_close ON bookings;
CREATE TRIGGER trg_release_reservations_on_booking_close AFTER UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION release_reservations_on_booking_close();

INSERT INTO nexusport_schema_versions(version, description) VALUES ('20261222_104',
  'Release reserved (planned) yard slots and pending reefer power requests when a booking closes before its container reaches the yard')
ON CONFLICT DO NOTHING;
COMMIT;
