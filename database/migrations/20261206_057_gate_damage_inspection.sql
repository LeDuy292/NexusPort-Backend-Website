-- Migration 057: Nghiệp vụ AI kiểm tra hư hỏng container khi quét tại cổng (NexusPort)
-- Tái sử dụng gate_transactions, yard_incident_reports, notifications, shipping_lines, users.
-- Bổ sung 6 bảng mới + trigger bất biến cho ảnh gốc, vết AI gốc và verification log.

BEGIN;

-- 1. Cấu hình ngưỡng phân loại mức độ hư hỏng (NULL shipping_line_id = mặc định toàn cảng)
CREATE TABLE IF NOT EXISTS severity_rule_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipping_line_id UUID NULL REFERENCES shipping_lines(id) ON DELETE CASCADE,
  dent_depth_severe_mm NUMERIC(8,2) NOT NULL DEFAULT 50.00 CHECK (dent_depth_severe_mm > 0),
  dent_depth_moderate_mm NUMERIC(8,2) NOT NULL DEFAULT 20.00 CHECK (dent_depth_moderate_mm > 0),
  moderate_area_ratio_severe NUMERIC(5,4) NOT NULL DEFAULT 0.3000 CHECK (moderate_area_ratio_severe > 0 AND moderate_area_ratio_severe <= 1),
  moderate_count_severe INTEGER NOT NULL DEFAULT 3 CHECK (moderate_count_severe >= 1),
  confidence_auto NUMERIC(4,3) NOT NULL DEFAULT 0.850 CHECK (confidence_auto > 0 AND confidence_auto <= 1),
  confidence_review NUMERIC(4,3) NOT NULL DEFAULT 0.600 CHECK (confidence_review >= 0 AND confidence_review < confidence_auto),
  max_rescan_attempts INTEGER NOT NULL DEFAULT 1 CHECK (max_rescan_attempts >= 0 AND max_rescan_attempts <= 3),
  pre_existing_iou_threshold NUMERIC(4,3) NOT NULL DEFAULT 0.500 CHECK (pre_existing_iou_threshold > 0 AND pre_existing_iou_threshold <= 1),
  sla_verify_minutes INTEGER NOT NULL DEFAULT 5 CHECK (sla_verify_minutes >= 1),
  sla_line_minutes INTEGER NOT NULL DEFAULT 60 CHECK (sla_line_minutes >= 5),
  version INTEGER NOT NULL DEFAULT 1,
  updated_by UUID NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Đảm bảo chỉ có 1 cấu hình mặc định (shipping_line_id IS NULL) và 1 cấu hình / hãng tàu
CREATE UNIQUE INDEX IF NOT EXISTS ux_severity_rule_configs_global
  ON severity_rule_configs ((1))
  WHERE shipping_line_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_severity_rule_configs_shipping_line
  ON severity_rule_configs (shipping_line_id)
  WHERE shipping_line_id IS NOT NULL;

-- Lịch sử chỉnh sửa cấu hình ngưỡng (chỉ Admin được sửa, lưu đầy đủ audit)
CREATE TABLE IF NOT EXISTS severity_rule_config_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES severity_rule_configs(id) ON DELETE CASCADE,
  shipping_line_id UUID NULL REFERENCES shipping_lines(id) ON DELETE SET NULL,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  change_reason TEXT NULL,
  updated_by UUID NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_severity_rule_config_history_cfg
  ON severity_rule_config_history (config_id, created_at DESC);

-- Seed cấu hình mặc định toàn cảng (idempotent)
INSERT INTO severity_rule_configs (
  shipping_line_id, dent_depth_severe_mm, dent_depth_moderate_mm,
  moderate_area_ratio_severe, moderate_count_severe,
  confidence_auto, confidence_review, max_rescan_attempts,
  pre_existing_iou_threshold, sla_verify_minutes, sla_line_minutes, version
)
SELECT NULL, 50.00, 20.00, 0.3000, 3, 0.850, 0.600, 1, 0.500, 5, 60, 1
WHERE NOT EXISTS (SELECT 1 FROM severity_rule_configs WHERE shipping_line_id IS NULL);

-- 2. Ảnh quét 6 mặt container tại cổng (bất biến: không sửa/xóa ảnh gốc)
CREATE TABLE IF NOT EXISTS gate_scan_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gate_transaction_id UUID NOT NULL REFERENCES gate_transactions(id) ON DELETE CASCADE,
  face VARCHAR(20) NOT NULL CHECK (face IN ('LEFT', 'RIGHT', 'FRONT', 'DOOR', 'ROOF', 'UNDERSIDE')),
  image_url TEXT NOT NULL,
  annotated_image_url TEXT NULL,
  quality_ok BOOLEAN NOT NULL DEFAULT TRUE,
  quality_issue VARCHAR(30) NULL CHECK (quality_issue IS NULL OR quality_issue IN ('BLUR', 'OCCLUDED', 'LOW_LIGHT', 'MISSING_FACE')),
  attempt_no INTEGER NOT NULL DEFAULT 1,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_gate_scan_images_tx
  ON gate_scan_images (gate_transaction_id, face);

-- 3. Phiếu báo cáo hư hỏng container (DamageReport)
CREATE TABLE IF NOT EXISTS damage_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  gate_transaction_id UUID NULL UNIQUE REFERENCES gate_transactions(id) ON DELETE SET NULL,
  container_no VARCHAR(20) NOT NULL,
  iso_type VARCHAR(16) NULL,
  lane_code VARCHAR(32) NULL,
  direction VARCHAR(10) NULL CHECK (direction IS NULL OR direction IN ('IN', 'OUT')),
  truck_plate VARCHAR(32) NULL,
  driver_id UUID NULL REFERENCES users(id),
  shipping_line_id UUID NULL REFERENCES shipping_lines(id),
  overall_severity SMALLINT NOT NULL DEFAULT 0 CHECK (overall_severity BETWEEN 0 AND 3),
  ai_severity SMALLINT NOT NULL DEFAULT 0 CHECK (ai_severity BETWEEN 0 AND 3),
  is_suspected BOOLEAN NOT NULL DEFAULT FALSE,
  triggered_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_version VARCHAR(80) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'NEW' CHECK (status IN (
    'NEW',
    'PENDING_VERIFICATION',
    'CONFIRMED_SEVERE',
    'AWAITING_LINE_DECISION',
    'UNDER_REPAIR',
    'RESOLVED',
    'DOWNGRADED',
    'REJECTED',
    'DISPUTED',
    'CLOSED'
  )),
  previous_status VARCHAR(32) NULL,
  verified_by UUID NULL REFERENCES users(id),
  verified_at TIMESTAMPTZ NULL,
  verification_result VARCHAR(20) NULL CHECK (verification_result IS NULL OR verification_result IN ('CONFIRMED', 'DOWNGRADED', 'UPGRADED')),
  verification_note TEXT NULL,
  disposition VARCHAR(32) NULL CHECK (disposition IS NULL OR disposition IN ('QUARANTINE', 'SEND_TO_MR', 'REJECT', 'SWAP_CONTAINER', 'WRITE_OFF')),
  disposition_by UUID NULL REFERENCES users(id),
  disposition_at TIMESTAMPTZ NULL,
  disposition_note TEXT NULL,
  eir_id VARCHAR(64) NULL,
  incident_id UUID NULL REFERENCES yard_incident_reports(id) ON DELETE SET NULL,
  is_disputed BOOLEAN NOT NULL DEFAULT FALSE,
  dispute_note TEXT NULL,
  driver_ack_at TIMESTAMPTZ NULL,
  driver_ack_by UUID NULL REFERENCES users(id),
  manual_inspection BOOLEAN NOT NULL DEFAULT FALSE,
  ai_missed BOOLEAN NOT NULL DEFAULT FALSE,
  is_dg_emergency BOOLEAN NOT NULL DEFAULT FALSE,
  in_retrain_queue BOOLEAN NOT NULL DEFAULT FALSE,
  rescan_count INTEGER NOT NULL DEFAULT 0,
  sla_verify_due_at TIMESTAMPTZ NULL,
  sla_verify_reminded_at TIMESTAMPTZ NULL,
  sla_line_due_at TIMESTAMPTZ NULL,
  sla_line_reminded_at TIMESTAMPTZ NULL,
  source_module VARCHAR(32) NOT NULL DEFAULT 'GATE_SCAN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS ix_damage_reports_container_created
  ON damage_reports (container_no, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_damage_reports_status_line
  ON damage_reports (status, shipping_line_id);

CREATE INDEX IF NOT EXISTS ix_damage_reports_lane
  ON damage_reports (lane_code, created_at DESC);

-- 4. Từng vết hư hỏng phát hiện được (DamageFinding: bản ghi source='AI' bất biến)
CREATE TABLE IF NOT EXISTS damage_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gate_transaction_id UUID NULL REFERENCES gate_transactions(id) ON DELETE CASCADE,
  damage_report_id UUID NULL REFERENCES damage_reports(id) ON DELETE CASCADE,
  scan_image_id UUID NULL REFERENCES gate_scan_images(id) ON DELETE SET NULL,
  damage_type VARCHAR(32) NOT NULL CHECK (damage_type IN (
    'HOLE', 'CUT_TEAR', 'DENT', 'BENT', 'BROKEN', 'CRACK',
    'CORROSION', 'MISSING_PART', 'DOOR_LOCK_DAMAGE', 'OLD_DG_LABEL'
  )),
  face VARCHAR(20) NOT NULL CHECK (face IN ('LEFT', 'RIGHT', 'FRONT', 'DOOR', 'ROOF', 'UNDERSIDE')),
  component VARCHAR(32) NOT NULL CHECK (component IN (
    'SIDE_PANEL', 'FRONT_PANEL', 'ROOF_PANEL', 'DOOR_PANEL',
    'CORNER_POST', 'CORNER_CASTING', 'TOP_RAIL', 'BOTTOM_RAIL', 'CROSS_MEMBER',
    'DOOR_LOCKING_BAR', 'DOOR_GASKET', 'CSC_PLATE', 'OTHER'
  )),
  bbox JSONB NULL,
  estimated_size_mm NUMERIC(10,2) NULL CHECK (estimated_size_mm IS NULL OR estimated_size_mm >= 0),
  estimated_depth_mm NUMERIC(10,2) NULL CHECK (estimated_depth_mm IS NULL OR estimated_depth_mm >= 0),
  area_ratio NUMERIC(6,4) NULL CHECK (area_ratio IS NULL OR (area_ratio >= 0 AND area_ratio <= 1)),
  confidence NUMERIC(5,4) NOT NULL DEFAULT 1.0000 CHECK (confidence >= 0 AND confidence <= 1),
  severity SMALLINT NOT NULL DEFAULT 0 CHECK (severity BETWEEN 0 AND 3),
  is_suspected BOOLEAN NOT NULL DEFAULT FALSE,
  is_pre_existing BOOLEAN NOT NULL DEFAULT FALSE,
  is_ignored_low_conf BOOLEAN NOT NULL DEFAULT FALSE,
  cedex_code VARCHAR(32) NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'AI' CHECK (source IN ('AI', 'MANUAL')),
  created_by UUID NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_damage_findings_report
  ON damage_findings (damage_report_id);

CREATE INDEX IF NOT EXISTS ix_damage_findings_tx
  ON damage_findings (gate_transaction_id);

-- 5. Nhật ký xác minh & chuyển trạng thái (VerificationLog: CHỈ ĐƯỢC THÊM, cấm sửa/xóa)
CREATE TABLE IF NOT EXISTS damage_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  damage_report_id UUID NOT NULL REFERENCES damage_reports(id) ON DELETE CASCADE,
  actor_id UUID NULL REFERENCES users(id),
  actor_name VARCHAR(120) NULL,
  action VARCHAR(40) NOT NULL,
  from_status VARCHAR(32) NULL,
  to_status VARCHAR(32) NULL,
  from_severity SMALLINT NULL,
  to_severity SMALLINT NULL,
  reason TEXT NULL,
  attachment_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_damage_verification_logs_report
  ON damage_verification_logs (damage_report_id, created_at ASC);

-- 6. Trigger bảo vệ bất biến (Immutability & Append-only)
CREATE OR REPLACE FUNCTION fn_prevent_verification_log_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'damage_verification_logs là bảng nhật ký chỉ thêm (append-only), không được sửa hoặc xóa.';
END;
$$;

DROP TRIGGER IF EXISTS trg_damage_verification_logs_immutable ON damage_verification_logs;
CREATE TRIGGER trg_damage_verification_logs_immutable
BEFORE UPDATE OR DELETE ON damage_verification_logs
FOR EACH ROW EXECUTE FUNCTION fn_prevent_verification_log_mutation();

CREATE OR REPLACE FUNCTION fn_prevent_ai_finding_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.source = 'AI' THEN
    -- Chỉ cho phép gắn damage_report_id lần đầu nếu trước đó NULL; mọi sửa đổi khác hoặc xóa đều bị chặn
    IF TG_OP = 'UPDATE' AND OLD.damage_report_id IS NULL AND NEW.damage_report_id IS NOT NULL
       AND NEW.damage_type = OLD.damage_type AND NEW.face = OLD.face
       AND NEW.component = OLD.component AND NEW.confidence = OLD.confidence
       AND NEW.severity = OLD.severity AND NEW.bbox IS NOT DISTINCT FROM OLD.bbox THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Kết quả AI gốc trong damage_findings (source=AI) là bất biến, không được sửa hoặc xóa.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_damage_findings_ai_immutable ON damage_findings;
CREATE TRIGGER trg_damage_findings_ai_immutable
BEFORE UPDATE OR DELETE ON damage_findings
FOR EACH ROW EXECUTE FUNCTION fn_prevent_ai_finding_mutation();

CREATE OR REPLACE FUNCTION fn_prevent_scan_image_original_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Ảnh quét gốc trong gate_scan_images không được xóa.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.image_url IS DISTINCT FROM OLD.image_url THEN
    RAISE EXCEPTION 'Đường dẫn ảnh gốc (image_url) trong gate_scan_images là bất biến.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gate_scan_images_immutable ON gate_scan_images;
CREATE TRIGGER trg_gate_scan_images_immutable
BEFORE UPDATE OR DELETE ON gate_scan_images
FOR EACH ROW EXECUTE FUNCTION fn_prevent_scan_image_original_mutation();

COMMIT;
