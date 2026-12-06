BEGIN;
CREATE UNIQUE INDEX IF NOT EXISTS ux_vehicle_dwell_notification_dedup
 ON cargo_notifications(dedup_key) WHERE event_type='VehicleDwellPaymentDue';
INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261206_084','Prevent duplicate per-user dwell payment notifications') ON CONFLICT DO NOTHING;
COMMIT;
