BEGIN;

-- Booking kết thúc (hủy / hết hạn / từ chối / hoàn tất) phải nhất quán ở mọi đường cập nhật
-- (giao diện C#, đồng bộ manifest Express, trigger dữ liệu demo):
--  1. Không được hủy / hết hạn / từ chối khi xe của booking còn ở trong cảng (đã Gate In, chưa Gate Out):
--     nếu không, tài xế & xe bị tính là đang bận mãi và phí lưu trú xe vẫn chạy.
--  2. Tự đặt trip_status và thời điểm hủy cho đúng trạng thái kết thúc.
--  3. Hủy booking không làm container rời vị trí trong bãi.
CREATE OR REPLACE FUNCTION booking_has_open_gate_in(p_booking uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM gate_transactions g
     WHERE g.booking_id = p_booking AND g.gate_type::text = 'gate_in' AND g.status::text = 'completed'
       AND NOT EXISTS (SELECT 1 FROM gate_transactions x
                        WHERE x.booking_id = p_booking AND x.gate_type::text = 'gate_out'
                          AND x.status::text = 'completed' AND x.checked_at >= g.checked_at))
$$;

CREATE OR REPLACE FUNCTION booking_terminal_state_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE plate text;
BEGIN
  IF NEW.status::text IN ('canceled', 'rejected', 'expired') THEN
    IF TG_OP = 'UPDATE' AND OLD.status::text NOT IN ('canceled', 'rejected', 'expired', 'completed')
       AND booking_has_open_gate_in(NEW.id) THEN
      plate := COALESCE(NULLIF(NEW.vehicle_plate, ''), 'của booking');
      RAISE EXCEPTION 'Không thể chuyển booking % sang "%": xe % đang ở trong cảng (đã vào cổng, chưa ra cổng). Hãy cho xe ra cổng trước, sau đó mới hủy booking.',
        NEW.booking_code, NEW.status::text, plate USING ERRCODE = '23514';
    END IF;
    NEW.trip_status := 'Cancelled';
    IF NEW.status::text = 'canceled' AND NEW.canceled_at IS NULL THEN NEW.canceled_at := now(); END IF;
    IF TG_OP = 'UPDATE' AND OLD.status::text NOT IN ('canceled', 'rejected', 'expired') THEN
      -- Đánh dấu giao dịch đang kết thúc booking để chốt "container giữ nguyên vị trí trong bãi"
      PERFORM set_config('nexusport.booking_closing', NEW.id::text, true);
    END IF;
  ELSIF NEW.status::text = 'completed' THEN
    NEW.trip_status := 'Completed';
  END IF;
  RETURN NEW;
END $$;

-- Chạy SAU các trigger BEFORE khác (tên xếp sau trg_zz_retired_booking_closed) để thấy trạng thái cuối cùng.
DROP TRIGGER IF EXISTS trg_zzz_booking_terminal_state_guard ON bookings;
CREATE TRIGGER trg_zzz_booking_terminal_state_guard BEFORE INSERT OR UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION booking_terminal_state_guard();

-- Hủy / hết hạn / từ chối booking không được gỡ container khỏi ô bãi.
-- Chỉ chặn trong đúng giao dịch kết thúc booking; di chuyển, xuất cổng, xếp tàu ở giao dịch khác không bị ảnh hưởng.
-- Container demo đã cho nghỉ (dọn bãi demo) được phép gỡ.
CREATE OR REPLACE FUNCTION keep_position_on_booking_close() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE closing text := NULLIF(current_setting('nexusport.booking_closing', true), '');
BEGIN
  IF closing IS NULL OR NOT OLD.is_current OR NEW.is_current THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM yard_demo_container_policy d WHERE d.container_id = OLD.container_id AND d.mode = 'retired') THEN
    RETURN NEW;
  END IF;
  -- Cho phép khi container được đặt sang ô mới trong cùng giao dịch (đảo vị trí)
  IF EXISTS (SELECT 1 FROM container_positions p WHERE p.container_id = OLD.container_id AND p.is_current AND p.id <> OLD.id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Hủy booking không được gỡ container khỏi vị trí trong bãi. Container vẫn phải giữ ô hiện tại.'
    USING ERRCODE = '23514';
END $$;

DROP TRIGGER IF EXISTS trg_keep_position_on_booking_close ON container_positions;
CREATE TRIGGER trg_keep_position_on_booking_close BEFORE UPDATE OF is_current ON container_positions
  FOR EACH ROW EXECUTE FUNCTION keep_position_on_booking_close();

-- Sửa dữ liệu cũ: trip_status / thời điểm hủy của booking đã kết thúc
UPDATE bookings SET trip_status = 'Cancelled'
 WHERE status::text IN ('canceled', 'rejected', 'expired') AND trip_status IS DISTINCT FROM 'Cancelled';
UPDATE bookings SET canceled_at = updated_at
 WHERE status::text = 'canceled' AND canceled_at IS NULL;
UPDATE bookings SET trip_status = 'Completed'
 WHERE status::text = 'completed' AND trip_status IS DISTINCT FROM 'Completed';

INSERT INTO nexusport_schema_versions(version, description) VALUES ('20261222_103',
  'Booking terminal states: block cancel/expire/reject while the truck is inside, keep trip_status and canceled_at consistent, keep yard positions when a booking closes')
ON CONFLICT DO NOTHING;
COMMIT;
