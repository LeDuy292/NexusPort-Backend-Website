-- Migration 086: ePort Service Refunds (4-step JWT-protected Bank Transfer refund workflow)
CREATE TABLE IF NOT EXISTS eport_service_refunds (
    id uuid PRIMARY KEY,
    draft_id uuid NOT NULL REFERENCES eport_service_drafts(id) ON DELETE CASCADE,
    payment_id uuid NULL REFERENCES eport_service_payments(id) ON DELETE SET NULL,
    carrier_id uuid NOT NULL REFERENCES carriers(id),
    amount numeric(18,2) NOT NULL CHECK (amount > 0),
    currency varchar(10) NOT NULL DEFAULT 'VND',
    status varchar(32) NOT NULL DEFAULT 'CANCEL_REQUESTED'
        CHECK (status IN ('CANCEL_REQUESTED', 'AWAITING_BANK_INFO', 'PENDING_TRANSFER', 'COMPLETED', 'REJECTED')),
    reason text NOT NULL,
    bank_name varchar(120) NULL,
    bank_account_number varchar(60) NULL,
    bank_account_holder varchar(160) NULL,
    recipient_email varchar(200) NULL,
    requested_by uuid NOT NULL REFERENCES users(id),
    requested_at timestamptz NOT NULL DEFAULT now(),
    cancel_approved_by uuid NULL REFERENCES users(id),
    cancel_approved_at timestamptz NULL,
    bank_submitted_at timestamptz NULL,
    processed_by uuid NULL REFERENCES users(id),
    processed_at timestamptz NULL,
    bank_transfer_ref varchar(120) NULL,
    admin_note text NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eport_service_refunds_draft
    ON eport_service_refunds(draft_id);

CREATE INDEX IF NOT EXISTS idx_eport_service_refunds_status_requested
    ON eport_service_refunds(status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_eport_service_refunds_carrier
    ON eport_service_refunds(carrier_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eport_service_refunds_active_draft
    ON eport_service_refunds(draft_id)
    WHERE status IN ('CANCEL_REQUESTED', 'AWAITING_BANK_INFO', 'PENDING_TRANSFER', 'COMPLETED');
