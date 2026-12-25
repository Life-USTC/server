ALTER TABLE "YoungEvent"
  ADD COLUMN "mapVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "mapPlaceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "YoungEvent_mapPlaceIds_idx" ON "YoungEvent" USING GIN ("mapPlaceIds");
CREATE INDEX "YoungEvent_mapVersion_id_idx" ON "YoungEvent" ("mapVersion", id);

-- The catalog importer runs outside the worker. Invalidate only on address edits,
-- including edits that leave the upstream timestamp unchanged.
CREATE FUNCTION invalidate_young_event_map() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."mapVersion" := 0;
  NEW."mapPlaceIds" := ARRAY[]::TEXT[];
  RETURN NEW;
END;
$$;

CREATE TRIGGER invalidate_young_event_map
BEFORE UPDATE OF location, places ON "YoungEvent"
FOR EACH ROW WHEN (OLD.location IS DISTINCT FROM NEW.location OR OLD.places IS DISTINCT FROM NEW.places)
EXECUTE FUNCTION invalidate_young_event_map();

-- Existing installations run migrations without recreating the application role.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT UPDATE ("mapVersion", "mapPlaceIds") ON TABLE public."YoungEvent" TO life_ustc_runtime;
  END IF;
END $$;
