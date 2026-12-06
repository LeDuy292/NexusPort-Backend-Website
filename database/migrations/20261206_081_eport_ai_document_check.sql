-- ============================================================================
-- Migration 081: AI Kiểm tra Chứng từ ePort (Chiều Nhập & Chiều Xuất)
-- Phạm vi: PICKUP_IMPORT_FULL (Lấy hàng nhập), DROPOFF_EXPORT_FULL (Hạ hàng xuất)
-- Không bao gồm luồng container rỗng (PICKUP_EMPTY / RETURN_EMPTY).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Cấu hình chứng từ bắt buộc / có điều kiện theo dịch vụ (chỉ Nhập & Xuất)
CREATE TABLE IF NOT EXISTS eport_doc_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type VARCHAR(40) NOT NULL CHECK (service_type IN ('PICKUP_IMPORT_FULL', 'DROPOFF_EXPORT_FULL')),
  document_type VARCHAR(40) NOT NULL CHECK (document_type IN (
    'E_DO', 'CUSTOMS_CLEARANCE', 'AUTHORIZATION_LETTER',
    'BOOKING', 'VGM', 'DG_DECLARATION', 'OTHER'
  )),
  required BOOLEAN NOT NULL DEFAULT TRUE,
  condition_expr VARCHAR(120),
  required_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_signature_or_stamp BOOLEAN NOT NULL DEFAULT FALSE,
  has_qr_or_barcode BOOLEAN NOT NULL DEFAULT FALSE,
  display_name VARCHAR(160) NOT NULL,
  description TEXT,
  sample_hint TEXT,
  display_order INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (service_type, document_type)
);

-- 2. Cấu hình ngưỡng & SLA kiểm tra chứng từ (có version và người sửa)
CREATE TABLE IF NOT EXISTS eport_doc_rule_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_key VARCHAR(64) NOT NULL UNIQUE DEFAULT 'GLOBAL',
  version INTEGER NOT NULL DEFAULT 1,
  ocr_confidence_min NUMERIC(4,3) NOT NULL DEFAULT 0.900,
  max_file_size_mb INTEGER NOT NULL DEFAULT 10,
  lookup_max_retries INTEGER NOT NULL DEFAULT 3,
  review_sla_minutes INTEGER NOT NULL DEFAULT 15,
  fraud_sla_minutes INTEGER NOT NULL DEFAULT 10,
  claim_timeout_minutes INTEGER NOT NULL DEFAULT 5,
  invalid_expire_hours INTEGER NOT NULL DEFAULT 48,
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 15,
  vgm_min_kg INTEGER NOT NULL DEFAULT 2000,
  vgm_max_kg INTEGER NOT NULL DEFAULT 35000,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS eport_doc_rule_config_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES eport_doc_rule_configs(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  changed_by UUID,
  change_reason TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Danh mục mã lỗi chứng từ (DOC-01 .. DOC-15)
CREATE TABLE IF NOT EXISTS eport_doc_error_catalog (
  code VARCHAR(20) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  level VARCHAR(30) NOT NULL CHECK (level IN ('A_TECHNICAL', 'B_MINOR', 'C_INVALID', 'D_SUSPECTED_FRAUD')),
  responsible_party VARCHAR(120) NOT NULL,
  message_template TEXT NOT NULL,
  remediation_hint TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Đơn kiểm tra chứng từ ePort (gắn với draft/registration ePort, optimistic locking version)
CREATE TABLE IF NOT EXISTS eport_doc_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code VARCHAR(64) NOT NULL UNIQUE,
  external_order_id UUID,
  service_type VARCHAR(40) NOT NULL CHECK (service_type IN ('PICKUP_IMPORT_FULL', 'DROPOFF_EXPORT_FULL')),
  customer_id UUID NOT NULL,
  customer_name VARCHAR(200),
  consignee_name VARCHAR(200),
  shipping_line_id UUID,
  shipping_line_code VARCHAR(40),
  container_nos JSONB NOT NULL DEFAULT '[]'::jsonb,
  iso_type VARCHAR(20),
  is_dangerous_goods BOOLEAN NOT NULL DEFAULT FALSE,
  planned_at TIMESTAMPTZ,
  status VARCHAR(32) NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
    'DRAFT', 'DOC_CHECKING', 'DOC_VALID', 'DOC_INVALID',
    'PENDING_REVIEW', 'REJECTED_FRAUD', 'EXPIRED', 'AWAITING_PAYMENT'
  )),
  doc_check_level VARCHAR(30) CHECK (doc_check_level IS NULL OR doc_check_level IN (
    'NONE', 'A_TECHNICAL', 'B_MINOR', 'C_INVALID', 'D_SUSPECTED_FRAUD'
  )),
  fraud_suspected BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1,
  claimed_by UUID,
  claimed_by_name VARCHAR(160),
  claimed_at TIMESTAMPTZ,
  claim_expires_at TIMESTAMPTZ,
  last_handled_by UUID,
  last_handled_by_name VARCHAR(160),
  last_handled_at TIMESTAMPTZ,
  doc_invalid_since TIMESTAMPTZ,
  last_check_run_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eport_doc_orders_customer ON eport_doc_orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eport_doc_orders_status ON eport_doc_orders(status, fraud_suspected, planned_at ASC);
CREATE INDEX IF NOT EXISTS idx_eport_doc_orders_external ON eport_doc_orders(external_order_id);

-- 5. Chứng từ khách tải lên (không xóa file gốc; khi tải lại đặt is_current = false)
CREATE TABLE IF NOT EXISTS eport_order_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES eport_doc_orders(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL CHECK (document_type IN (
    'E_DO', 'CUSTOMS_CLEARANCE', 'AUTHORIZATION_LETTER',
    'BOOKING', 'VGM', 'DG_DECLARATION', 'OTHER'
  )),
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  file_url TEXT NOT NULL,
  file_data_base64 TEXT,
  file_hash VARCHAR(64) NOT NULL,
  uploaded_by UUID NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_current BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_eport_order_docs_order_current ON eport_order_documents(order_id, document_type, is_current);
CREATE INDEX IF NOT EXISTS idx_eport_order_docs_hash ON eport_order_documents(file_hash);

-- 6. Kết quả OCR & phân loại tài liệu (BẤT BIẾN)
CREATE TABLE IF NOT EXISTS eport_document_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_document_id UUID NOT NULL REFERENCES eport_order_documents(id) ON DELETE CASCADE,
  detected_type VARCHAR(40),
  type_confidence NUMERIC(5,4),
  fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  qr_payloads JSONB NOT NULL DEFAULT '[]'::jsonb,
  signature_detected BOOLEAN NOT NULL DEFAULT FALSE,
  stamp_detected BOOLEAN NOT NULL DEFAULT FALSE,
  quality_ok BOOLEAN NOT NULL DEFAULT TRUE,
  quality_issue VARCHAR(40),
  model_version VARCHAR(80) NOT NULL DEFAULT 'nexusport-doc-ai-v1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eport_doc_extractions_doc ON eport_document_extractions(order_document_id, created_at DESC);

-- 7. Lượt kiểm tra bộ chứng từ (BẤT BIẾN sau khi kết thúc)
CREATE TABLE IF NOT EXISTS eport_document_check_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES eport_doc_orders(id) ON DELETE CASCADE,
  trigger VARCHAR(24) NOT NULL CHECK (trigger IN ('UPLOAD', 'AUTO_RECHECK', 'MANUAL')),
  files_hash_key VARCHAR(128),
  overall_level VARCHAR(30) NOT NULL DEFAULT 'NONE',
  requires_manual_review BOOLEAN NOT NULL DEFAULT FALSE,
  superseded BOOLEAN NOT NULL DEFAULT FALSE,
  duration_ms INTEGER,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_eport_doc_runs_order ON eport_document_check_runs(order_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_eport_doc_runs_idemp ON eport_document_check_runs(order_id, files_hash_key);

-- 8. Chi tiết lỗi từng lượt kiểm tra (BẤT BIẾN)
CREATE TABLE IF NOT EXISTS eport_document_check_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  check_run_id UUID NOT NULL REFERENCES eport_document_check_runs(id) ON DELETE CASCADE,
  order_document_id UUID REFERENCES eport_order_documents(id) ON DELETE SET NULL,
  code VARCHAR(20) NOT NULL,
  level VARCHAR(30) NOT NULL CHECK (level IN ('A_TECHNICAL', 'B_MINOR', 'C_INVALID', 'D_SUSPECTED_FRAUD')),
  layer INTEGER NOT NULL DEFAULT 3,
  field VARCHAR(80),
  expected_value TEXT,
  actual_value TEXT,
  responsible_party VARCHAR(120),
  message_for_customer TEXT NOT NULL,
  message_for_staff TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eport_doc_errors_run ON eport_document_check_errors(check_run_id);
CREATE INDEX IF NOT EXISTS idx_eport_doc_errors_code ON eport_document_check_errors(code, created_at DESC);

-- 9. Nhật ký quyết định duyệt của nhân viên (CHỈ THÊM - APPEND ONLY)
CREATE TABLE IF NOT EXISTS eport_document_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES eport_doc_orders(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL,
  reviewer_name VARCHAR(160),
  reviewer_role VARCHAR(64),
  decision VARCHAR(32) NOT NULL CHECK (decision IN ('APPROVED', 'REJECTED', 'FRAUD_CONFIRMED', 'FRAUD_CLEARED')),
  note TEXT,
  retrain_queued BOOLEAN NOT NULL DEFAULT FALSE,
  previous_status VARCHAR(32),
  next_status VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eport_doc_reviews_order ON eport_document_reviews(order_id, created_at DESC);

-- 10. Theo dõi sử dụng số chứng từ (1 chứng từ chỉ gắn với 1 đơn đang hiệu lực)
CREATE TABLE IF NOT EXISTS eport_document_usages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_no VARCHAR(120) NOT NULL,
  document_type VARCHAR(40) NOT NULL,
  order_id UUID NOT NULL REFERENCES eport_doc_orders(id) ON DELETE CASCADE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eport_doc_usage_active
  ON eport_document_usages(UPPER(document_no), document_type)
  WHERE active = TRUE;

-- 11. Trigger chống sửa/xóa bản ghi bất biến (audit & OCR)
CREATE OR REPLACE FUNCTION prevent_eport_doc_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Bản ghi kiểm tra chứng từ ePort (%) là bất biến, không được phép sửa hoặc xóa.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eport_doc_reviews_append_only ON eport_document_reviews;
CREATE TRIGGER trg_eport_doc_reviews_append_only
  BEFORE UPDATE OR DELETE ON eport_document_reviews
  FOR EACH ROW EXECUTE FUNCTION prevent_eport_doc_immutable_mutation();

DROP TRIGGER IF EXISTS trg_eport_doc_extractions_immutable ON eport_document_extractions;
CREATE TRIGGER trg_eport_doc_extractions_immutable
  BEFORE UPDATE OR DELETE ON eport_document_extractions
  FOR EACH ROW EXECUTE FUNCTION prevent_eport_doc_immutable_mutation();

DROP TRIGGER IF EXISTS trg_eport_doc_errors_immutable ON eport_document_check_errors;
CREATE TRIGGER trg_eport_doc_errors_immutable
  BEFORE UPDATE OR DELETE ON eport_document_check_errors
  FOR EACH ROW EXECUTE FUNCTION prevent_eport_doc_immutable_mutation();

-- ============================================================================
-- SEED MẶC ĐỊNH: CHỈ CHIỀU NHẬP (PICKUP_IMPORT_FULL) & CHIỀU XUẤT (DROPOFF_EXPORT_FULL)
-- ============================================================================

INSERT INTO eport_doc_rule_configs (scope_key)
VALUES ('GLOBAL')
ON CONFLICT (scope_key) DO NOTHING;

INSERT INTO eport_doc_requirements (
  service_type, document_type, required, condition_expr, required_fields,
  requires_signature_or_stamp, has_qr_or_barcode, display_name, description, sample_hint, display_order
) VALUES
  -- CHIỀU NHẬP (PICKUP_IMPORT_FULL)
  (
    'PICKUP_IMPORT_FULL', 'E_DO', TRUE, NULL,
    '["doNumber","shippingLine","blNumber","containerNo","consigneeName","validUntil"]'::jsonb,
    FALSE, TRUE,
    'Lệnh giao hàng điện tử (e-D/O)',
    'Lệnh giao hàng do hãng tàu cấp, có mã QR và thời hạn hiệu lực.',
    'Ưu tiên tải file PDF gốc từ hãng tàu (Maersk, MSC, CMA CGM, COSCO, Hapag-Lloyd...).',
    1
  ),
  (
    'PICKUP_IMPORT_FULL', 'CUSTOMS_CLEARANCE', TRUE, NULL,
    '["declarationNo","containerNo","clearanceStatus"]'::jsonb,
    FALSE, TRUE,
    'Chứng từ hải quan qua khu vực giám sát (Nhập khẩu)',
    'Tờ khai hải quan đã thông quan / danh sách container đủ điều kiện qua khu vực giám sát (có mã vạch).',
    'Bản in mã vạch hải quan rõ nét, không bị cắt mép.',
    2
  ),
  (
    'PICKUP_IMPORT_FULL', 'AUTHORIZATION_LETTER', FALSE, 'applicantNotConsignee=true',
    '["grantorName","granteeName","referenceNo","issueDate"]'::jsonb,
    TRUE, FALSE,
    'Giấy giới thiệu của chủ hàng',
    'Bắt buộc khi người đặt dịch vụ trên ePort không phải là chủ hàng (Consignee) ghi trên e-D/O.',
    'Có chữ ký và đóng dấu hợp lệ của chủ hàng, ghi rõ số container hoặc số B/L.',
    3
  ),
  -- CHIỀU XUẤT (DROPOFF_EXPORT_FULL)
  (
    'DROPOFF_EXPORT_FULL', 'BOOKING', TRUE, NULL,
    '["bookingNo","shippingLine","vesselVoyage","portOfDischarge","cutoffTime"]'::jsonb,
    FALSE, TRUE,
    'Booking xác nhận hạ hàng xuất (Booking Confirmation)',
    'Xác nhận đặt chỗ của hãng tàu ghi rõ số Booking, tàu/chuyến, cảng đích và giờ cắt máng.',
    'Bản PDF Booking Confirmation do hãng tàu phát hành.',
    1
  ),
  (
    'DROPOFF_EXPORT_FULL', 'CUSTOMS_CLEARANCE', TRUE, NULL,
    '["declarationNo","containerNo","clearanceStatus"]'::jsonb,
    FALSE, TRUE,
    'Chứng từ hải quan hàng xuất (Mã vạch)',
    'Tờ khai hải quan xuất khẩu đủ điều kiện qua khu vực giám sát cảng.',
    'Bản in mã vạch hải quan xuất khẩu đọc rõ mã vạch.',
    2
  ),
  (
    'DROPOFF_EXPORT_FULL', 'VGM', TRUE, NULL,
    '["containerNo","vgmWeightKg","declarantName","weighingMethod","declarationDate"]'::jsonb,
    TRUE, FALSE,
    'Phiếu xác nhận khối lượng toàn bộ container (VGM)',
    'Khai báo khối lượng toàn bộ container theo quy định SOLAS (Phương pháp 1 hoặc 2).',
    'Ghi rõ số container, tổng trọng lượng (kg), phương pháp cân và chữ ký người khai.',
    3
  ),
  (
    'DROPOFF_EXPORT_FULL', 'DG_DECLARATION', FALSE, 'isDangerousGoods=true',
    '["containerNo","unNumber","dgClass","declarantName"]'::jsonb,
    TRUE, FALSE,
    'Tờ khai hàng nguy hiểm (DG Declaration)',
    'Bắt buộc khi lô hàng xuất khẩu là hàng nguy hiểm (DG).',
    'Ghi rõ số UN, nhóm hàng nguy hiểm (IMDG Class) và xác nhận của chủ hàng.',
    4
  )
ON CONFLICT (service_type, document_type) DO NOTHING;

-- Seed Danh mục mã lỗi DOC-01 .. DOC-15
INSERT INTO eport_doc_error_catalog (code, title, level, responsible_party, message_template, remediation_hint) VALUES
  ('DOC-01', 'File mờ, thiếu trang hoặc không đọc được mã QR/mã vạch', 'A_TECHNICAL', 'Khách hàng',
   'Tệp chứng từ {documentName} không đảm bảo chất lượng ({detail}).',
   'Vui lòng tải lại bản gốc rõ nét, ưu tiên định dạng PDF không bị cắt mép.'),
  ('DOC-02', 'Tải sai loại chứng từ vào ô yêu cầu', 'C_INVALID', 'Khách hàng',
   'Ô {expectedDoc} đang nhận chứng từ loại {actualDoc}.',
   'Vui lòng tải đúng loại chứng từ được yêu cầu vào đúng vị trí.'),
  ('DOC-03', 'Thiếu thông tin bắt buộc hoặc thiếu chữ ký/dấu', 'C_INVALID', 'Bên phát hành',
   'Chứng từ {documentName} bị thiếu thông tin bắt buộc: {detail}.',
   'Đề nghị bên phát hành cấp lại bản đầy đủ thông tin, chữ ký/dấu theo quy định.'),
  ('DOC-04', 'e-D/O hoặc Booking đã hết hạn hiệu lực', 'C_INVALID', 'Khách hàng → Hãng tàu',
   'Chứng từ {documentName} đã hết hạn vào ngày {actualValue}.',
   'Vui lòng gia hạn e-D/O / Booking trên NexusPort hoặc liên hệ hãng tàu.'),
  ('DOC-05', 'Container chưa thông quan hoặc đang bị hải quan giữ', 'C_INVALID', 'Khách hàng / Đại lý hải quan',
   'Container {containerNo} chưa đủ điều kiện thông quan ({detail}).',
   'Vui lòng hoàn tất thủ tục thông quan hải quan; hệ thống sẽ tự kiểm tra lại.'),
  ('DOC-06', 'Hãng tàu đang giữ container (Shipping Line Hold)', 'C_INVALID', 'Khách hàng → Hãng tàu',
   'Container {containerNo} hiện đang bị hãng tàu giữ ({detail}).',
   'Vui lòng liên hệ hãng tàu để gỡ lệnh giữ (hold).'),
  ('DOC-07', 'Thông tin container / hãng tàu / loại ISO không khớp', 'C_INVALID', 'Khách hàng hoặc bên phát hành',
   'Trường {field} không khớp: chứng từ ghi "{actualValue}", đơn đăng ký ghi "{expectedValue}".',
   'Kiểm tra lại thông tin đã nhập trên đơn dịch vụ hoặc xin cấp lại chứng từ đúng.'),
  ('DOC-08', 'Người đặt không phải chủ hàng và thiếu giấy giới thiệu', 'C_INVALID', 'Khách hàng',
   'Tài khoản đặt dịch vụ không trùng tên chủ hàng ({expectedValue}) trên e-D/O và chưa có Giấy giới thiệu hợp lệ.',
   'Vui lòng bổ sung Giấy giới thiệu có chữ ký/dấu của chủ hàng.'),
  ('DOC-09', 'Thiếu VGM hoặc khối lượng VGM bất hợp lý', 'C_INVALID', 'Chủ hàng',
   'Hồ sơ hàng xuất thiếu phiếu VGM hoặc khối lượng VGM ({actualValue}) vượt ngưỡng an toàn container.',
   'Vui lòng khai báo lại phiếu VGM đúng tải trọng quy định SOLAS.'),
  ('DOC-10', 'Hàng nguy hiểm (DG) thiếu tờ khai hàng nguy hiểm', 'C_INVALID', 'Chủ hàng',
   'Lô hàng được khai báo là hàng nguy hiểm (DG) nhưng chưa nộp Tờ khai hàng nguy hiểm.',
   'Vui lòng bổ sung Tờ khai hàng nguy hiểm (DG Declaration) đầy đủ số UN và nhóm IMDG.'),
  ('DOC-11', 'Sai lệch nhỏ về chính tả hoặc định dạng', 'B_MINOR', 'Bên phát hành',
   'Có sai lệch nhỏ ở trường {field} ({actualValue} / {expectedValue}).',
   'Bạn không cần thao tác thêm; nhân viên thủ tục cảng sẽ rà soát và duyệt.'),
  ('DOC-12', 'Chứng từ đã được sử dụng cho đơn dịch vụ khác', 'D_SUSPECTED_FRAUD', 'Nội bộ cảng',
   'Chứng từ đang được xác minh.',
   'Chứng từ số {actualValue} đã gắn với đơn đang hiệu lực khác ({expectedValue}).'),
  ('DOC-13', 'Số chứng từ / mã QR không tồn tại trong hệ thống gốc', 'D_SUSPECTED_FRAUD', 'Nội bộ cảng',
   'Chứng từ đang được xác minh.',
   'Không tìm thấy mã chứng từ/QR {actualValue} trong hệ thống nguồn gốc.'),
  ('DOC-14', 'Nội dung OCR khác bản gốc ở trường quan trọng', 'D_SUSPECTED_FRAUD', 'Nội bộ cảng',
   'Chứng từ đang được xác minh.',
   'Phát hiện sai lệch trường quan trọng {field}: OCR="{actualValue}" khác bản gốc="{expectedValue}".'),
  ('DOC-15', 'Số container sai chữ số kiểm tra chuẩn ISO 6346', 'C_INVALID', 'Khách hàng',
   'Số container "{actualValue}" không hợp lệ theo chuẩn ISO 6346 (check digit đúng phải là {expectedValue}).',
   'Vui lòng kiểm tra và nhập lại chính xác số container gồm 4 chữ cái và 7 chữ số.')
ON CONFLICT (code) DO NOTHING;
