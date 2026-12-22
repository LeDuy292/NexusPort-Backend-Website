BEGIN;
ALTER TABLE terminal_vessel_events DROP CONSTRAINT IF EXISTS terminal_vessel_events_action_check;
ALTER TABLE terminal_vessel_events ADD CONSTRAINT terminal_vessel_events_action_check
 CHECK(action IN ('arrive','load','exclude','depart','receive'));
INSERT INTO nexusport_schema_versions(version,description)
 VALUES('20261222_093','Allow audited replay-safe dispatcher intake reconciliation events')
 ON CONFLICT(version) DO NOTHING;
COMMIT;
