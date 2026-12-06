BEGIN;
CREATE SEQUENCE IF NOT EXISTS carrier_dwell_payment_code_seq START 82000000000;
CREATE TABLE IF NOT EXISTS carrier_dwell_payments (
 gate_in_id uuid PRIMARY KEY REFERENCES vehicle_dwell_visits(gate_in_id),
 amount integer NOT NULL CHECK(amount>0),
 order_code bigint NOT NULL DEFAULT nextval('carrier_dwell_payment_code_seq') UNIQUE,
 checkout_url text, status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PAID','CANCELLED')),
 bank_reference text, paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS carrier_billing_mail (
 carrier_id uuid PRIMARY KEY REFERENCES carriers(id),
 enabled boolean NOT NULL DEFAULT false, next_at timestamptz NOT NULL,
 last_sent_at timestamptz, last_error text, updated_by uuid REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS carrier_billing_mail_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), carrier_id uuid NOT NULL REFERENCES carriers(id),
 period_at timestamptz NOT NULL, recipient text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(carrier_id,period_at)
);
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261206_082','Carrier billing dashboard, dwell payments and monthly statements') ON CONFLICT DO NOTHING;
COMMIT;
