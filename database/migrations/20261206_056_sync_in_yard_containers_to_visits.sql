-- Migration 056: Đồng bộ 100% container đang in_yard sang container_visits
-- và tự động duy trì đồng bộ realtime ở tầng DB mỗi khi container vào/rời bãi.

BEGIN;

-- 1. Nâng các container_visits đang 'planned' của container đã 'in_yard' lên 'active' (nếu container chưa có visit 'active')
WITH candidates AS (
  SELECT DISTINCT ON (cv.container_id) cv.id, c.arrived_at, c.updated_at, c.created_at
  FROM container_visits cv
  JOIN containers c ON c.id = cv.container_id
  WHERE c.status = 'in_yard'
    AND cv.visit_status = 'planned'
    AND NOT EXISTS (
      SELECT 1 FROM container_visits a
      WHERE a.container_id = cv.container_id AND a.visit_status = 'active'
    )
  ORDER BY cv.container_id, cv.updated_at DESC
)
UPDATE container_visits cv
SET visit_status = 'active',
    started_at = COALESCE(cv.started_at, candidates.arrived_at, candidates.updated_at, candidates.created_at, NOW()),
    updated_at = NOW()
FROM candidates
WHERE cv.id = candidates.id;

-- 2. Backfill toàn bộ container đang 'in_yard' nhưng chưa có dòng 'active' trong container_visits
INSERT INTO container_visits (
  visit_reference,
  container_id,
  vessel_call_id,
  visit_status,
  load_status,
  cargo_type,
  gross_weight_kg,
  customer_name,
  started_at,
  source_type,
  movement_type,
  data_status,
  seal_number,
  required_power_kw,
  pickup_code,
  created_at,
  updated_at
)
SELECT
  'YARD-SYNC-' || c.container_no || '-' || SUBSTRING(REPLACE(c.id::text, '-', ''), 1, 8),
  c.id,
  c.vessel_call_id,
  'active',
  CASE WHEN c.gross_weight_kg IS NOT NULL AND c.gross_weight_kg > 5000 THEN 'full' ELSE 'unknown' END,
  c.cargo_type,
  c.gross_weight_kg,
  COALESCE(sl.full_name, sl.short_name, 'Lưu bãi Cảng Tiên Sa'),
  COALESCE(c.arrived_at, c.updated_at, c.created_at, NOW()),
  'port_vessel',
  'vessel_discharge',
  'verified',
  c.seal_no,
  CASE WHEN c.cargo_type = 'reefer'::cargo_type AND c.required_power_kw > 0 THEN c.required_power_kw ELSE NULL END,
  'YD-' || UPPER(SUBSTRING(MD5(c.id::text || '-' || c.container_no), 1, 4))
       || '-' || UPPER(SUBSTRING(MD5(c.id::text || '-' || c.container_no), 5, 4))
       || '-' || UPPER(SUBSTRING(MD5(c.id::text || '-' || c.container_no), 9, 4)),
  COALESCE(c.arrived_at, c.created_at, NOW()),
  NOW()
FROM containers c
LEFT JOIN shipping_lines sl ON sl.id = c.shipping_line_id
WHERE c.status = 'in_yard'
  AND NOT EXISTS (
    SELECT 1 FROM container_visits cv
    WHERE cv.container_id = c.id AND cv.visit_status = 'active'
  )
ON CONFLICT (visit_reference) DO UPDATE
SET visit_status = 'active',
    completed_at = NULL,
    updated_at = NOW();

-- 3. Trigger tự động đồng bộ container_visits mỗi khi containers.status đổi sang in_yard hoặc rời bãi
CREATE OR REPLACE FUNCTION fn_sync_container_visit_on_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_planned_id UUID;
  v_customer_name TEXT;
  v_ref TEXT;
  v_pickup TEXT;
BEGIN
  IF NEW.status = 'in_yard' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'in_yard') THEN
    IF NOT EXISTS (
      SELECT 1 FROM container_visits
      WHERE container_id = NEW.id AND visit_status = 'active'
    ) THEN
      SELECT id INTO v_planned_id
      FROM container_visits
      WHERE container_id = NEW.id AND visit_status = 'planned'
      ORDER BY updated_at DESC
      LIMIT 1;

      IF v_planned_id IS NOT NULL THEN
        UPDATE container_visits
        SET visit_status = 'active',
            started_at = COALESCE(started_at, NEW.arrived_at, NOW()),
            updated_at = NOW()
        WHERE id = v_planned_id;
      ELSE
        SELECT COALESCE(full_name, short_name) INTO v_customer_name FROM shipping_lines WHERE id = NEW.shipping_line_id LIMIT 1;
        v_ref := 'YARD-SYNC-' || NEW.container_no || '-' || SUBSTRING(REPLACE(gen_random_uuid()::text, '-', ''), 1, 8);
        v_pickup := 'YD-' || UPPER(SUBSTRING(MD5(gen_random_uuid()::text), 1, 4))
                 || '-' || UPPER(SUBSTRING(MD5(gen_random_uuid()::text), 5, 4))
                 || '-' || UPPER(SUBSTRING(MD5(gen_random_uuid()::text), 9, 4));

        INSERT INTO container_visits (
          visit_reference, container_id, vessel_call_id, visit_status, load_status,
          cargo_type, gross_weight_kg, customer_name, started_at,
          source_type, movement_type, data_status, seal_number, required_power_kw,
          pickup_code, created_at, updated_at
        ) VALUES (
          v_ref,
          NEW.id,
          NEW.vessel_call_id,
          'active',
          CASE WHEN NEW.gross_weight_kg IS NOT NULL AND NEW.gross_weight_kg > 5000 THEN 'full' ELSE 'unknown' END,
          NEW.cargo_type,
          NEW.gross_weight_kg,
          COALESCE(v_customer_name, 'Lưu bãi Cảng Tiên Sa'),
          COALESCE(NEW.arrived_at, NOW()),
          'port_vessel',
          'vessel_discharge',
          'verified',
          NEW.seal_no,
          CASE WHEN NEW.cargo_type = 'reefer'::cargo_type AND NEW.required_power_kw > 0 THEN NEW.required_power_kw ELSE NULL END,
          v_pickup,
          NOW(),
          NOW()
        );
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'in_yard' AND NEW.status IN ('gate_out', 'loaded', 'expected') THEN
    UPDATE container_visits
    SET visit_status = 'completed',
        completed_at = GREATEST(NOW(), COALESCE(started_at, NOW())),
        updated_at = NOW()
    WHERE container_id = NEW.id AND visit_status = 'active';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_container_visit_on_status_change ON containers;
CREATE TRIGGER trg_sync_container_visit_on_status_change
AFTER INSERT OR UPDATE OF status ON containers
FOR EACH ROW
EXECUTE FUNCTION fn_sync_container_visit_on_status_change();

COMMIT;
