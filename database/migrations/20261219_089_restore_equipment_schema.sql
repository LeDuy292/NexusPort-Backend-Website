BEGIN;

-- Older shared installations lost the legacy lowercase table while retaining
-- the independent "Equipments" yard module. Restore the schema contract only;
-- never copy operational equipment or invent availability/assignments.
DO $$ BEGIN
  IF to_regtype('public.equipment_type') IS NULL THEN
    CREATE TYPE public.equipment_type AS ENUM ('crane','rtg','reach_stacker','truck','forklift');
  END IF;
  IF to_regtype('public.equipment_status') IS NULL THEN
    CREATE TYPE public.equipment_status AS ENUM ('available','working','maintenance','inactive');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.equipment (
  id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  code varchar(50) NOT NULL UNIQUE,
  name varchar(120) NOT NULL,
  type public.equipment_type NOT NULL,
  status public.equipment_status DEFAULT 'available' NOT NULL,
  current_block_id uuid,
  created_at timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.equipment'::regclass
    AND conname='fk_equipment_current_block_id_yard_blocks_id') THEN
    ALTER TABLE public.equipment ADD CONSTRAINT fk_equipment_current_block_id_yard_blocks_id
      FOREIGN KEY(current_block_id) REFERENCES public.yard_blocks(id);
  END IF;
END $$;

COMMIT;
