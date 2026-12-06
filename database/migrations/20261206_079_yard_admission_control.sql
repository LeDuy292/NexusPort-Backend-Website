BEGIN;

CREATE TABLE IF NOT EXISTS yard_admission_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  automatic boolean NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO nexusport_schema_versions(version, description)
VALUES ('20261206_079', 'Điều khiển cấp lệnh vào cổng tự động')
ON CONFLICT (version) DO NOTHING;

COMMIT;
