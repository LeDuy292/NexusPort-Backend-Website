BEGIN;
-- Actual terminal milestones and replay-safe dispatcher actions. No business data seeded.
CREATE TABLE IF NOT EXISTS terminal_vessel_calls (
 call_key text PRIMARY KEY,
 arrived_at timestamptz, arrived_by uuid REFERENCES users(id),
 departed_at timestamptz, departed_by uuid REFERENCES users(id),
 version integer NOT NULL DEFAULT 0 CHECK(version>=0),
 CHECK(departed_at IS NULL OR arrived_at IS NULL OR departed_at>=arrived_at)
);
CREATE TABLE IF NOT EXISTS terminal_vessel_events (
 request_id uuid PRIMARY KEY,
 call_key text NOT NULL REFERENCES terminal_vessel_calls(call_key),
 action text NOT NULL CHECK(action IN ('arrive','load','exclude','depart')),
 actor_id uuid NOT NULL REFERENCES users(id),
 payload jsonb NOT NULL, result jsonb NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_terminal_events_call ON terminal_vessel_events(call_key,occurred_at DESC);
INSERT INTO nexusport_schema_versions(version,description)
 VALUES('20261211_086','Dispatcher vessel and yard overview, actual arrival and departure, audited batch loading')
 ON CONFLICT(version) DO NOTHING;
COMMIT;
