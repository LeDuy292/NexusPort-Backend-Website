BEGIN;

CREATE OR REPLACE FUNCTION yard_position_code(value text)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  parts text[] := regexp_match(btrim(value),
    '^([a-z][a-z0-9]*)[._-]B?([0-9]{1,9})[._-]R?([0-9]{1,9})[._-]T?([0-9]{1,9})$', 'i');
  bay text;
  row_no text;
BEGIN
  IF parts IS NULL OR parts[2]::integer < 1 OR parts[3]::integer < 1 OR parts[4]::integer < 1 THEN
    RETURN value;
  END IF;
  bay := parts[2]::integer::text;
  row_no := parts[3]::integer::text;
  RETURN concat_ws('.', upper(parts[1]), lpad(bay, greatest(2, length(bay)), '0'),
    lpad(row_no, greatest(2, length(row_no)), '0'), parts[4]::integer);
END;
$$;

CREATE OR REPLACE FUNCTION normalize_yard_task_positions()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."FromLocation" := yard_position_code(NEW."FromLocation");
  NEW."ToLocation" := yard_position_code(NEW."ToLocation");
  NEW."CompletedLocation" := yard_position_code(NEW."CompletedLocation");
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_yard_task_positions ON yard_tasks;
CREATE TRIGGER trg_normalize_yard_task_positions
  BEFORE INSERT OR UPDATE OF "FromLocation", "ToLocation", "CompletedLocation" ON yard_tasks
  FOR EACH ROW EXECUTE FUNCTION normalize_yard_task_positions();

CREATE OR REPLACE FUNCTION normalize_yard_receipt_position()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.location_coordinate := yard_position_code(NEW.location_coordinate);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_yard_receipt_position ON yard_receipts;
CREATE TRIGGER trg_normalize_yard_receipt_position BEFORE INSERT ON yard_receipts
  FOR EACH ROW EXECUTE FUNCTION normalize_yard_receipt_position();

INSERT INTO nexusport_schema_versions(version, description)
VALUES ('20261206_080', 'Chuẩn hóa mã vị trí bãi theo Block.Bay.Row.Tier')
ON CONFLICT (version) DO NOTHING;

COMMIT;
