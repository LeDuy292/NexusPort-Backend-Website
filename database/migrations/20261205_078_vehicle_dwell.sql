BEGIN;

CREATE TABLE IF NOT EXISTS vehicle_dwell_visits (
  gate_in_id uuid PRIMARY KEY REFERENCES gate_transactions(id),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  truck_id uuid REFERENCES trucks(id),
  vehicle_plate text,
  entered_at timestamptz NOT NULL,
  deadline_at timestamptz NOT NULL CHECK (deadline_at > entered_at),
  rate_vnd integer NOT NULL CHECK (rate_vnd > 0 AND rate_vnd % 2 = 0),
  gate_out_id uuid UNIQUE REFERENCES gate_transactions(id),
  exited_at timestamptz CHECK (exited_at >= entered_at),
  calculated_fee_vnd integer,
  adjusted_fee_vnd integer CHECK (adjusted_fee_vnd BETWEEN 0 AND calculated_fee_vnd),
  revision integer NOT NULL DEFAULT 0,
  CHECK ((gate_out_id IS NULL AND exited_at IS NULL AND calculated_fee_vnd IS NULL)
      OR (gate_out_id IS NOT NULL AND exited_at IS NOT NULL AND calculated_fee_vnd >= 0
          AND calculated_fee_vnd IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS vehicle_dwell_one_open_booking
  ON vehicle_dwell_visits (booking_id) WHERE gate_out_id IS NULL;
CREATE INDEX IF NOT EXISTS vehicle_dwell_open_deadline
  ON vehicle_dwell_visits (deadline_at, gate_in_id) WHERE gate_out_id IS NULL;
CREATE INDEX IF NOT EXISTS vehicle_dwell_fee_queue
  ON vehicle_dwell_visits ((revision > 0), exited_at DESC, gate_in_id) WHERE calculated_fee_vnd > 0;

CREATE TABLE IF NOT EXISTS vehicle_dwell_reviews (
  gate_in_id uuid NOT NULL REFERENCES vehicle_dwell_visits(gate_in_id),
  revision integer NOT NULL CHECK (revision > 0),
  reviewed_by uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  amount_vnd integer NOT NULL CHECK (amount_vnd >= 0),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gate_in_id, revision)
);

CREATE OR REPLACE FUNCTION vehicle_dwell_fee(seconds_over numeric, hourly_rate integer)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN seconds_over <= 0 THEN 0 ELSE
    (floor(seconds_over / 3600) * hourly_rate
      + CASE
          WHEN mod(seconds_over, 3600) = 0 THEN 0
          WHEN mod(seconds_over, 3600) <= 1800 THEN hourly_rate / 2
          ELSE hourly_rate
        END)::integer
  END
$$;

CREATE OR REPLACE FUNCTION record_vehicle_dwell_passage()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  passage_at timestamptz := COALESCE(NEW.completed_at, NEW.checked_at);
  allowed_minutes integer;
BEGIN
  IF NEW.status <> 'completed' OR NEW.booking_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'completed' THEN RETURN NEW; END IF;
  END IF;

  IF NEW.gate_type = 'gate_in' THEN
    -- One allowance per operation (drop-off / pickup), including multi-container bookings.
    SELECT COALESCE(sum(CASE WHEN has_oog THEN 150 ELSE 100 END), 100)::integer
      INTO allowed_minutes
    FROM (
      SELECT bool_or(COALESCE(v.cargo_type, cd.cargo_type)::text IN ('oversized','out_of_gauge')) AS has_oog
      FROM booking_containers bc
      LEFT JOIN container_visits v ON v.id = bc.container_visit_id
      LEFT JOIN container_declarations cd ON cd.id = bc.declaration_id
      WHERE bc.booking_id = NEW.booking_id
      GROUP BY yard_booking_direction(bc.booking_id, bc.container_id)
    ) operations;

    INSERT INTO vehicle_dwell_visits
      (gate_in_id, booking_id, truck_id, vehicle_plate, entered_at, deadline_at, rate_vnd)
    VALUES (NEW.id, NEW.booking_id, NEW.truck_id, NEW.plate_number_detected, passage_at,
            passage_at + make_interval(mins => allowed_minutes), 50000)
    ON CONFLICT DO NOTHING;
  ELSIF NEW.gate_type = 'gate_out' THEN
    UPDATE vehicle_dwell_visits
    SET gate_out_id = NEW.id, exited_at = passage_at,
        calculated_fee_vnd = vehicle_dwell_fee(extract(epoch FROM passage_at - deadline_at), rate_vnd)
    WHERE booking_id = NEW.booking_id AND gate_out_id IS NULL AND entered_at <= passage_at
      AND (NEW.truck_id IS NULL OR truck_id IS NULL OR truck_id = NEW.truck_id);
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS trg_record_vehicle_dwell_passage ON gate_transactions;
CREATE TRIGGER trg_record_vehicle_dwell_passage AFTER INSERT OR UPDATE OF status ON gate_transactions
  FOR EACH ROW EXECUTE FUNCTION record_vehicle_dwell_passage();

INSERT INTO nexusport_schema_versions(version, description)
VALUES ('20261205_078', 'Theo dõi lưu trú phương tiện và duyệt phí quá giờ')
ON CONFLICT (version) DO NOTHING;

COMMIT;
