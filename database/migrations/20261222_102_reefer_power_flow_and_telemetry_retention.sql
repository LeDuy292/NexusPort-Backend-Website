BEGIN;

-- 1. Một ổ cắm cho mỗi ô bãi có điện chưa có ổ (ổ gắn cố định với ô: reefer_plugs.slot_id là UNIQUE).
INSERT INTO reefer_plugs (slot_id, plug_code)
SELECT ys.id,
       'PLG-' || yb.code || '-' || lpad(ys.bay::text, 2, '0') || '-' || lpad(ys.row_no::text, 2, '0') || '-' || ys.tier::text
  FROM yard_slots ys
  JOIN yard_blocks yb ON yb.id = ys.block_id
 WHERE ys.has_reefer_plug
   AND NOT EXISTS (SELECT 1 FROM reefer_plugs p WHERE p.slot_id = ys.id)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION reefer_is_container(p_container uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT COALESCE(bool_or(c.is_reefer IS TRUE OR ct.category::text = 'reefer' OR c.cargo_type::text = 'perishable'
                          OR COALESCE(ct.code, '') ~* '(RF|RH|RE|HR)'), false)
    FROM containers c LEFT JOIN container_types ct ON ct.id = c.container_type_id
   WHERE c.id = p_container
$$;

-- 2. Hạ container lạnh vào ô có ổ cắm: tự tạo yêu cầu cấp điện và giữ trước ổ cắm của chính ô đó.
--    Nhân viên chỉ còn cắm cáp và bấm "xác nhận có điện". Lỗi ở đây không được chặn thao tác nâng hạ.
CREATE OR REPLACE FUNCTION reefer_reserve_plug_on_placement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  plug record; req_id uuid; bk record; sess record; slot_label text;
BEGIN
  IF NOT NEW.is_current OR NEW.removed_at IS NOT NULL OR NOT reefer_is_container(NEW.container_id) THEN
    RETURN NEW;
  END IF;
  BEGIN
    SELECT s.id, s.plug_id, s.session_status INTO sess
      FROM reefer_power_sessions s
     WHERE s.container_id = NEW.container_id AND s.session_status IN ('AWAITING_POWER', 'ACTIVE')
     LIMIT 1;
    IF sess.id IS NOT NULL THEN
      -- Đang có điện, hoặc ổ giữ trước đã đúng ô: không làm gì. Chỉ dời chỗ giữ khi cont chưa được cắm điện.
      IF sess.session_status = 'ACTIVE' OR EXISTS (SELECT 1 FROM reefer_plugs p WHERE p.id = sess.plug_id AND p.slot_id = NEW.slot_id) THEN
        RETURN NEW;
      END IF;
      UPDATE reefer_power_sessions SET session_status = 'CANCELLED', is_active = FALSE, ended_at = now(),
             termination_reason = 'Container đã được chuyển sang ô khác trước khi cắm điện', updated_at = now()
       WHERE id = sess.id;
      UPDATE reefer_plugs SET usage_status = 'AVAILABLE', is_available = (technical_status = 'HEALTHY'), updated_at = now()
       WHERE id = sess.plug_id AND usage_status = 'RESERVED';
      -- Dùng lại yêu cầu cấp điện cũ cho ô mới
      UPDATE reefer_power_requests SET status = 'PENDING_ASSIGNMENT', updated_at = now()
       WHERE id = (SELECT request_id FROM reefer_power_sessions WHERE id = sess.id) AND status = 'ASSIGNED';
    END IF;

    SELECT p.id, p.plug_code INTO plug FROM reefer_plugs p
     WHERE p.slot_id = NEW.slot_id AND p.usage_status = 'AVAILABLE' AND p.technical_status = 'HEALTHY'
     FOR UPDATE SKIP LOCKED;

    SELECT b.id, b.booking_code, b.target_temperature, b.temp_tolerance, b.required_power_kw INTO bk
      FROM booking_containers bc JOIN bookings b ON b.id = bc.booking_id
     WHERE bc.container_id = NEW.container_id
     ORDER BY b.created_at DESC LIMIT 1;

    SELECT r.id INTO req_id FROM reefer_power_requests r
     WHERE r.container_id = NEW.container_id AND r.status = 'PENDING_ASSIGNMENT'
     ORDER BY r.created_at DESC LIMIT 1;
    IF req_id IS NULL THEN
      INSERT INTO reefer_power_requests (request_no, container_id, target_temperature, temperature_unit, temp_tolerance,
             required_power_kw, cargo_description, special_instructions, status, booking_id, booking_code)
      VALUES ('RPR-AUTO-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
              NEW.container_id, COALESCE(bk.target_temperature, -18), 'C', COALESCE(bk.temp_tolerance, 2),
              bk.required_power_kw, 'Hàng lạnh hạ bãi', 'Tạo tự động khi hạ container lạnh vào bãi',
              'PENDING_ASSIGNMENT', bk.id, bk.booking_code)
      RETURNING id INTO req_id;
    END IF;

    IF plug.id IS NULL THEN
      RETURN NEW; -- Ô không có ổ trống: yêu cầu nằm chờ phân bổ trên trang Quản lý cont lạnh.
    END IF;

    SELECT yb.code || '.' || lpad(ys.bay::text, 2, '0') || '.' || lpad(ys.row_no::text, 2, '0') || '.' || ys.tier INTO slot_label
      FROM yard_slots ys JOIN yard_blocks yb ON yb.id = ys.block_id WHERE ys.id = NEW.slot_id;
    UPDATE reefer_plugs SET usage_status = 'RESERVED', is_available = FALSE, updated_at = now() WHERE id = plug.id;
    UPDATE reefer_power_requests SET status = 'ASSIGNED', updated_at = now() WHERE id = req_id;
    INSERT INTO reefer_power_sessions (container_id, plug_id, request_id, assigned_by, assigned_at, session_status,
           actual_power_status, is_active, note, booking_id, booking_code, required_power_kw)
    VALUES (NEW.container_id, plug.id, req_id, NEW.placed_by, now(), 'AWAITING_POWER', 'UNKNOWN', TRUE,
            'Tự động giữ ổ ' || plug.plug_code || ' khi hạ container vào ô ' || COALESCE(slot_label, '?') || ', chờ cắm cáp và xác nhận có điện',
            bk.id, bk.booking_code, bk.required_power_kw);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'reefer_reserve_plug_on_placement %: %', NEW.container_id, SQLERRM;
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_reefer_reserve_plug_on_placement ON container_positions;
CREATE TRIGGER trg_reefer_reserve_plug_on_placement
  AFTER INSERT OR UPDATE OF is_current, slot_id, removed_at ON container_positions
  FOR EACH ROW EXECUTE FUNCTION reefer_reserve_plug_on_placement();

-- 3. Nhiệt độ: giữ bản ghi chi tiết 24 giờ gần nhất; cũ hơn thì gom thành 1 dòng mỗi giờ (min/avg/max).
--    Bản ghi bất thường được giữ nguyên để tra cứu sự cố. Bộ ghi (C# và Node) không phải thay đổi.
CREATE TABLE IF NOT EXISTS reefer_temperature_hourly (
  session_id uuid NOT NULL REFERENCES reefer_power_sessions(id) ON DELETE CASCADE,
  bucket_start timestamptz NOT NULL,
  temperature_unit varchar(4) NOT NULL DEFAULT 'C',
  samples integer NOT NULL,
  min_return numeric(6,2), avg_return numeric(6,2), max_return numeric(6,2),
  min_supply numeric(6,2), avg_supply numeric(6,2), max_supply numeric(6,2),
  avg_ambient numeric(6,2),
  PRIMARY KEY (session_id, bucket_start)
);
COMMENT ON TABLE reefer_temperature_hourly IS 'Nhiệt độ cont lạnh đã gom theo giờ cho bản ghi cũ hơn 24 giờ; bản ghi bất thường vẫn nằm ở reefer_temperature_records.';

CREATE TABLE IF NOT EXISTS reefer_maintenance_state (
  id boolean PRIMARY KEY DEFAULT TRUE CHECK (id),
  last_compacted_at timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO reefer_maintenance_state(id) VALUES (TRUE) ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS ix_reefer_temp_session_time ON reefer_temperature_records(session_id, recorded_at);

CREATE OR REPLACE FUNCTION reefer_compact_temperature(p_keep interval DEFAULT interval '24 hours') RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE cutoff timestamptz := date_trunc('hour', now() - p_keep); moved integer;
BEGIN
  WITH old AS (
    DELETE FROM reefer_temperature_records r
     WHERE r.recorded_at < cutoff AND NOT COALESCE(r.is_abnormal, false)
    RETURNING r.session_id, r.recorded_at, r.temperature_unit, r.return_temperature, r.supply_temperature, r.ambient_temperature
  ), agg AS (
    SELECT session_id, date_trunc('hour', recorded_at) AS bucket, max(COALESCE(temperature_unit, 'C')) AS unit, count(*) AS n,
           min(return_temperature) mnr, avg(return_temperature) avr, max(return_temperature) mxr,
           min(supply_temperature) mns, avg(supply_temperature) avs, max(supply_temperature) mxs, avg(ambient_temperature) ava
      FROM old GROUP BY 1, 2
  ), ins AS (
    INSERT INTO reefer_temperature_hourly AS h (session_id, bucket_start, temperature_unit, samples,
           min_return, avg_return, max_return, min_supply, avg_supply, max_supply, avg_ambient)
    SELECT session_id, bucket, unit, n, mnr, avr, mxr, mns, avs, mxs, ava FROM agg
    ON CONFLICT (session_id, bucket_start) DO UPDATE SET
      avg_return = (h.avg_return * h.samples + EXCLUDED.avg_return * EXCLUDED.samples) / (h.samples + EXCLUDED.samples),
      avg_supply = CASE WHEN h.avg_supply IS NULL THEN EXCLUDED.avg_supply WHEN EXCLUDED.avg_supply IS NULL THEN h.avg_supply
                        ELSE (h.avg_supply * h.samples + EXCLUDED.avg_supply * EXCLUDED.samples) / (h.samples + EXCLUDED.samples) END,
      avg_ambient = COALESCE(EXCLUDED.avg_ambient, h.avg_ambient),
      min_return = LEAST(h.min_return, EXCLUDED.min_return), max_return = GREATEST(h.max_return, EXCLUDED.max_return),
      min_supply = LEAST(h.min_supply, EXCLUDED.min_supply), max_supply = GREATEST(h.max_supply, EXCLUDED.max_supply),
      samples = h.samples + EXCLUDED.samples
    RETURNING 1
  )
  SELECT COALESCE(sum(n), 0)::integer INTO moved FROM agg, (SELECT count(*) FROM ins) _;
  UPDATE reefer_maintenance_state SET last_compacted_at = now();
  RETURN moved;
END $$;

-- Tự chạy dọn tối đa 1 lần mỗi giờ khi có bản ghi nhiệt độ mới; không cần lịch chạy riêng trên Railway.
CREATE OR REPLACE FUNCTION reefer_compact_temperature_if_due() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM reefer_maintenance_state WHERE last_compacted_at < now() - interval '1 hour')
     AND pg_try_advisory_xact_lock(hashtext('reefer_compact_temperature')) THEN
    BEGIN
      PERFORM reefer_compact_temperature();
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'reefer_compact_temperature: %', SQLERRM;
    END;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_reefer_compact_temperature ON reefer_temperature_records;
CREATE TRIGGER trg_reefer_compact_temperature AFTER INSERT ON reefer_temperature_records
  FOR EACH STATEMENT EXECUTE FUNCTION reefer_compact_temperature_if_due();

INSERT INTO nexusport_schema_versions(version, description) VALUES ('20261222_102',
  'Reefer: plugs for powered slots, auto power request and plug reservation on yard placement, hourly temperature rollup with 24h raw retention')
ON CONFLICT DO NOTHING;
COMMIT;
