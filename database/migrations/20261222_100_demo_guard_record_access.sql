BEGIN;
CREATE OR REPLACE FUNCTION guard_demo_container_operation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE identity uuid; policy text; block text;
BEGIN
 IF TG_TABLE_NAME='container_positions' AND NOT COALESCE((to_jsonb(NEW)->>'is_current')::boolean,false) THEN RETURN NEW; END IF;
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
 IF policy='density_only' AND TG_TABLE_NAME='persistent_yard_reservations' AND (to_jsonb(NEW)->>'block_code') IN ('E04','F01') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Container thuộc dữ liệu demo cũ hoặc chỉ dùng test mật độ E04/F01; hãy chọn container mới cho nghiệp vụ.' USING ERRCODE='23514';
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_100','Use generic trigger records safely across all guarded yard tables') ON CONFLICT DO NOTHING;
COMMIT;
