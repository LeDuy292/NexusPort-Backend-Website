-- 20261221_090_eport_customs_verifications.sql
-- Lưu kết quả phân tích OCR AI (Azure AI Vision) và trạng thái kiểm duyệt/xác nhận Hải quan độc lập của Dispatcher.

CREATE TABLE IF NOT EXISTS eport_customs_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id UUID NOT NULL REFERENCES eport_service_drafts(id) ON DELETE CASCADE,
  flow VARCHAR(16) NOT NULL CHECK (flow IN ('IMPORT', 'EXPORT')),
  document_type VARCHAR(64) NOT NULL DEFAULT 'CustomsDeclaration',
  document_file_name VARCHAR(255),
  document_file_url TEXT,
  ocr_provider VARCHAR(64) NOT NULL DEFAULT 'AZURE_AI_VISION',
  ocr_raw_text TEXT,
  ocr_extracted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ocr_confidence NUMERIC(5,4) NOT NULL DEFAULT 0,
  ai_checks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_verdict VARCHAR(24) NOT NULL DEFAULT 'PENDING'
    CHECK (ai_verdict IN ('PENDING', 'AI_PASSED', 'AI_WARNING', 'AI_FAILED')),
  customs_status VARCHAR(24) NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (customs_status IN ('PENDING_REVIEW', 'CUSTOMS_APPROVED', 'CUSTOMS_REJECTED')),
  declaration_number VARCHAR(64),
  customs_channel VARCHAR(24),
  clearance_status VARCHAR(48),
  tax_code VARCHAR(32),
  verified_by UUID REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  dispatcher_note TEXT,
  reject_reason TEXT,
  scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_eport_customs_verifications_draft UNIQUE (draft_id)
);

CREATE INDEX IF NOT EXISTS idx_eport_customs_verifications_status
  ON eport_customs_verifications (customs_status, updated_at DESC);
