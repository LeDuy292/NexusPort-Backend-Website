BEGIN;
CREATE TABLE IF NOT EXISTS yard_demo_container_policy (
 container_id uuid PRIMARY KEY REFERENCES containers(id),
 mode text NOT NULL CHECK(mode IN ('retired','density_only')),
 batch_id uuid NOT NULL,
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION guard_demo_container_operation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE identity uuid; policy text; block text;
BEGIN
 IF TG_TABLE_NAME='container_positions' AND NOT NEW.is_current THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='yard_tasks' THEN
   IF NEW."IsDeleted" OR lower(NEW."Status") IN ('completed','cancelled','canceled','gatedout') THEN RETURN NEW; END IF;
   identity:=NEW."ContainerId";
 ELSIF TG_TABLE_NAME='persistent_yard_reservations' THEN
   SELECT id INTO identity FROM containers WHERE upper(container_no)=upper(NEW.container_no);
 ELSE identity:=NEW.container_id;
 END IF;
 SELECT mode INTO policy FROM yard_demo_container_policy WHERE container_id=identity;
 IF policy IS NULL THEN RETURN NEW; END IF;
 IF policy='density_only' AND TG_TABLE_NAME='container_positions' THEN
   SELECT b.code INTO block FROM yard_slots s JOIN yard_blocks b ON b.id=s.block_id WHERE s.id=NEW.slot_id;
   IF block IN ('E04','F01') THEN RETURN NEW; END IF;
 END IF;
 IF policy='density_only' AND TG_TABLE_NAME='persistent_yard_reservations' AND NEW.block_code IN ('E04','F01') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Container thuộc dữ liệu demo cũ hoặc chỉ dùng test mật độ E04/F01; hãy chọn container mới cho nghiệp vụ.' USING ERRCODE='23514';
END $$;
DROP TRIGGER IF EXISTS trg_demo_booking_guard ON booking_containers;
CREATE TRIGGER trg_demo_booking_guard BEFORE INSERT OR UPDATE OF container_id,container_visit_id ON booking_containers FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
DROP TRIGGER IF EXISTS trg_demo_position_guard ON container_positions;
CREATE TRIGGER trg_demo_position_guard BEFORE INSERT OR UPDATE OF is_current,slot_id ON container_positions FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
DROP TRIGGER IF EXISTS trg_demo_reservation_guard ON yard_slot_reservations;
CREATE TRIGGER trg_demo_reservation_guard BEFORE INSERT OR UPDATE OF container_id,slot_id ON yard_slot_reservations FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
DROP TRIGGER IF EXISTS trg_demo_persistent_guard ON persistent_yard_reservations;
CREATE TRIGGER trg_demo_persistent_guard BEFORE INSERT OR UPDATE ON persistent_yard_reservations FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();
DROP TRIGGER IF EXISTS trg_demo_task_guard ON yard_tasks;
CREATE TRIGGER trg_demo_task_guard BEFORE INSERT OR UPDATE OF "Status","ContainerId","ToLocation" ON yard_tasks FOR EACH ROW EXECUTE FUNCTION guard_demo_container_operation();

CREATE OR REPLACE FUNCTION retire_demo_manifest_nodes(node jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE result jsonb; k text; v jsonb; number text; restricted boolean;
BEGIN
 IF jsonb_typeof(node)='array' THEN
   SELECT COALESCE(jsonb_agg(retire_demo_manifest_nodes(e) ORDER BY ord),'[]'::jsonb) INTO result FROM jsonb_array_elements(node) WITH ORDINALITY a(e,ord); RETURN result;
 END IF;
 IF jsonb_typeof(node)<>'object' THEN RETURN node; END IF;
 result:='{}'::jsonb;
 FOR k,v IN SELECT * FROM jsonb_each(node) LOOP
   IF k IN ('history','documents','eportDocuments','transportDocuments','plannedYardSlot','plannedAutoYardSlot','yardReleaseOriginal') THEN result:=result||jsonb_build_object(k,v);
   ELSE result:=result||jsonb_build_object(k,retire_demo_manifest_nodes(v)); END IF;
 END LOOP;
 number:=upper(trim(COALESCE(node->>'containerNumber',node->>'containerNo',node->>'containerId','')));
 SELECT EXISTS(SELECT 1 FROM containers c JOIN yard_demo_container_policy p ON p.container_id=c.id WHERE upper(c.container_no)=number) INTO restricted;
 IF restricted THEN
   IF NOT node ? 'yardReleaseOriginal' THEN result:=result||jsonb_build_object('yardReleaseOriginal',jsonb_build_object('yardSlot',node->'yardSlot','autoYardSlot',node->'autoYardSlot','reservedSlot',node->'reservedSlot')); END IF;
   result:=result||jsonb_build_object('syncDisabled',true,'yardReleased',true,'yardSlot',NULL,'autoYardSlot',NULL,'reservedSlot',NULL,'allocatedSlot',NULL,'resolvedSlot',NULL,'yardLocationSource','demo_retired');
 END IF;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION guard_retired_demo_manifest() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.payload:=retire_demo_manifest_nodes(NEW.payload);
 IF TG_OP='UPDATE' AND NEW.payload IS DISTINCT FROM OLD.payload AND NEW.revision=OLD.revision THEN NEW.revision:=OLD.revision+1; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_zz_demo_manifest_guard ON shipping_manifests;
CREATE TRIGGER trg_zz_demo_manifest_guard BEFORE INSERT OR UPDATE OF payload ON shipping_manifests FOR EACH ROW EXECUTE FUNCTION guard_retired_demo_manifest();
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_099','Prevent retired demo containers and density-only stock from reentering operational yard flows') ON CONFLICT DO NOTHING;
COMMIT;
