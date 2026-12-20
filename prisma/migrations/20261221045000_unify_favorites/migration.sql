BEGIN;

-- The outgoing Worker can still add and remove bookmarks while the new Worker
-- is building. Remember which memberships we created so an old bookmark delete
-- can undo the import without deleting an existing role or reminder choice.
ALTER TABLE public."SavedItem"
  ADD COLUMN "createdSubscription" boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.import_saved_memberships() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $import$
BEGIN
  IF NEW."sectionJwId" IS NOT NULL THEN
    INSERT INTO public."UserSectionSubscription" ("userId", "sectionId", "createdAt")
      SELECT NEW."userId", s.id, NEW."savedAt"
      FROM public."Section" s WHERE s."jwId" = NEW."sectionJwId"
      ON CONFLICT ("userId", "sectionId") DO NOTHING;
  ELSE
    -- Match youngEventState's compact JSON, including nulls, punctuation and
    -- UTC milliseconds. Importing an event must not invent a change alert.
    INSERT INTO public."UserYoungEventSubscription"
      (id, "userId", "youngId", "createdAt", "observedState")
      SELECT gen_random_uuid()::text, NEW."userId", e."youngId", NEW."savedAt",
        array_to_json(ARRAY[
          to_json(e.name), to_json(e.location), to_json(e.status),
          to_json(e."signupStatusCode"), to_json(e."sourceMissing"),
          to_json(to_char(e."startAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
          to_json(to_char(e."endAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
          to_json(to_char(e."applyStartAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
          to_json(to_char(e."applyEndAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
        ])::text
      FROM public."YoungEvent" e WHERE e."youngId" = NEW."eventYoungId"
      ON CONFLICT ("userId", "youngId") DO NOTHING;
  END IF;
  NEW."createdSubscription" := FOUND;
  RETURN NEW;
END
$import$;
REVOKE ALL ON FUNCTION public.import_saved_memberships() FROM PUBLIC;
CREATE TRIGGER import_saved_memberships
  BEFORE INSERT OR UPDATE OF "createdSubscription" ON public."SavedItem"
  FOR EACH ROW WHEN (NEW."sectionJwId" IS NOT NULL OR NEW."eventYoungId" IS NOT NULL)
  EXECUTE FUNCTION public.import_saved_memberships();

-- Both delete paths see the source row already removed. A user who changed
-- their role or disabled any reminder has made an explicit subscription choice.
CREATE FUNCTION public.clear_legacy_favorite() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $clear$
BEGIN
  IF TG_TABLE_NAME = 'SavedItem' THEN
    IF OLD."sectionJwId" IS NOT NULL THEN
      DELETE FROM public."UserSectionSubscription" u USING public."Section" s
      WHERE u."userId" = OLD."userId" AND u."sectionId" = s.id
        AND s."jwId" = OLD."sectionJwId" AND u.kind = 'regular';
    ELSE
      DELETE FROM public."UserYoungEventSubscription"
      WHERE "userId" = OLD."userId" AND "youngId" = OLD."eventYoungId"
        AND "remindSignup" AND "remindDeadline" AND "remindStart";
    END IF;
  ELSIF TG_TABLE_NAME = 'UserSectionSubscription' THEN
    DELETE FROM public."SavedItem" b USING public."Section" s
    WHERE b."userId" = OLD."userId" AND s.id = OLD."sectionId"
      AND b."sectionJwId" = s."jwId";
  ELSE
    DELETE FROM public."SavedItem"
    WHERE "userId" = OLD."userId" AND "eventYoungId" = OLD."youngId";
  END IF;
  RETURN NULL;
END
$clear$;
REVOKE ALL ON FUNCTION public.clear_legacy_favorite() FROM PUBLIC;
CREATE TRIGGER clear_legacy_favorite AFTER DELETE ON public."SavedItem"
  FOR EACH ROW WHEN (OLD."createdSubscription") EXECUTE FUNCTION public.clear_legacy_favorite();
CREATE TRIGGER clear_legacy_favorite AFTER DELETE ON public."UserSectionSubscription"
  FOR EACH ROW EXECUTE FUNCTION public.clear_legacy_favorite();
CREATE TRIGGER clear_legacy_favorite AFTER DELETE ON public."UserYoungEventSubscription"
  FOR EACH ROW EXECUTE FUNCTION public.clear_legacy_favorite();

-- FORCE ROW LEVEL SECURITY stays in effect. Only the migration owner within
-- this transaction can seed all users. Normal writes retain owner isolation.
CREATE POLICY favorite_import_update ON public."SavedItem" FOR UPDATE TO CURRENT_USER
  USING (true) WITH CHECK (true);
CREATE POLICY favorite_import ON public."SavedItem" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_import ON public."UserSectionSubscription" FOR INSERT TO CURRENT_USER WITH CHECK (true);
CREATE POLICY favorite_import ON public."UserYoungEventSubscription" FOR INSERT TO CURRENT_USER WITH CHECK (true);
-- ON CONFLICT also checks the proposed row against SELECT policies.
CREATE POLICY favorite_import_read ON public."UserSectionSubscription" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_import_read ON public."UserYoungEventSubscription" FOR SELECT TO CURRENT_USER USING (true);
UPDATE public."SavedItem" SET "createdSubscription" = false
WHERE "sectionJwId" IS NOT NULL OR "eventYoungId" IS NOT NULL;
DROP POLICY favorite_import_read ON public."UserYoungEventSubscription";
DROP POLICY favorite_import_read ON public."UserSectionSubscription";
DROP POLICY favorite_import ON public."UserYoungEventSubscription";
DROP POLICY favorite_import ON public."UserSectionSubscription";
DROP POLICY favorite_import ON public."SavedItem";

DROP POLICY favorite_import_update ON public."SavedItem";

COMMIT;
