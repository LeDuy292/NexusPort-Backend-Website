BEGIN;

-- Allow syncing payment_status on eport_service_registrations (UNPAID/NOT_REQUIRED/PENDING/PAID/FAILED)
-- while keeping all financial & registration snapshot columns strictly immutable.

ALTER TABLE eport_service_registrations
  DROP CONSTRAINT IF EXISTS eport_service_registrations_payment_status_check;

ALTER TABLE eport_service_registrations
  ADD CONSTRAINT eport_service_registrations_payment_status_check
  CHECK (payment_status IN ('UNPAID', 'NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED'));

CREATE OR REPLACE FUNCTION guard_eport_service_registration_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.draft_id IS NOT DISTINCT FROM OLD.draft_id
     AND NEW.carrier_id IS NOT DISTINCT FROM OLD.carrier_id
     AND NEW.confirmed_by IS NOT DISTINCT FROM OLD.confirmed_by
     AND NEW.number IS NOT DISTINCT FROM OLD.number
     AND NEW.draft_version IS NOT DISTINCT FROM OLD.draft_version
     AND NEW.quote_token IS NOT DISTINCT FROM OLD.quote_token
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.currency IS NOT DISTINCT FROM OLD.currency
     AND NEW.total IS NOT DISTINCT FROM OLD.total
     AND NEW.snapshot IS NOT DISTINCT FROM OLD.snapshot
     AND NEW.confirmed_at IS NOT DISTINCT FROM OLD.confirmed_at
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Confirmed service registration snapshots are immutable.' USING ERRCODE='23514';
END $$;

INSERT INTO nexusport_schema_versions(version, description)
VALUES('20261205_054', 'Allow payment_status transitions on eport_service_registrations while keeping financial snapshots immutable')
ON CONFLICT(version) DO NOTHING;

COMMIT;
