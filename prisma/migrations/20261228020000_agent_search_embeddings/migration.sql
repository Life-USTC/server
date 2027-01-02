BEGIN;

ALTER TABLE public."YoungEvent" ADD COLUMN "searchEmbeddingVersion" smallint;
ALTER TABLE public."CampusItem" ADD COLUMN "searchEmbeddingVersion" smallint;

CREATE INDEX "YoungEvent_pending_search_embedding_idx"
  ON public."YoungEvent" (id)
  WHERE "searchEmbeddingVersion" IS NULL AND NOT "sourceMissing";
CREATE INDEX "CampusItem_pending_search_embedding_idx"
  ON public."CampusItem" ("revisionId", position)
  WHERE "searchEmbeddingVersion" IS NULL;

-- Importers can update catalog facts without changing upstream timestamps.
-- Only changes to the embedded text need to invalidate this checkpoint.
CREATE FUNCTION public.invalidate_agent_search_embedding() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW."searchEmbeddingVersion" := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER invalidate_young_event_search_embedding
BEFORE UPDATE OF name, organizer, department, location ON public."YoungEvent"
FOR EACH ROW WHEN (
  ROW(OLD.name, OLD.organizer, OLD.department, OLD.location)
    IS DISTINCT FROM ROW(NEW.name, NEW.organizer, NEW.department, NEW.location)
)
EXECUTE FUNCTION public.invalidate_agent_search_embedding();

CREATE TRIGGER invalidate_campus_item_search_embedding
BEFORE UPDATE OF title, tags, locations, audiences, action ON public."CampusItem"
FOR EACH ROW WHEN (
  ROW(OLD.title, OLD.tags, OLD.locations, OLD.audiences, OLD.action)
    IS DISTINCT FROM ROW(NEW.title, NEW.tags, NEW.locations, NEW.audiences, NEW.action)
)
EXECUTE FUNCTION public.invalidate_agent_search_embedding();

DO $roles$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT UPDATE ("searchEmbeddingVersion") ON TABLE public."YoungEvent" TO life_ustc_runtime;
  END IF;
END
$roles$;

COMMIT;
