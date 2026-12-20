BEGIN;

-- Database migrations precede Worker deployment. Keep the old columns readable
-- until every writer has switched, then run the same import once more before
-- retiring them. Only the migration owner can perform the cross-owner import.
CREATE FUNCTION public.import_saved_memberships() RETURNS void
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $import$
  INSERT INTO public."UserSectionSubscription" ("userId", "sectionId", "createdAt")
    SELECT b."userId", s.id, b."savedAt"
    FROM public."SavedItem" b JOIN public."Section" s ON s."jwId" = b."sectionJwId"
    ORDER BY b."userId", s.id
    ON CONFLICT ("userId", "sectionId") DO NOTHING;

  -- Match youngEventState's compact JSON exactly, including nulls, embedded
  -- punctuation and UTC milliseconds. A save must not invent a change alert.
  INSERT INTO public."UserYoungEventSubscription"
    (id, "userId", "youngId", "createdAt", "observedState")
    SELECT gen_random_uuid()::text, b."userId", e."youngId", b."savedAt",
      array_to_json(ARRAY[
        to_json(e.name), to_json(e.location), to_json(e.status),
        to_json(e."signupStatusCode"), to_json(e."sourceMissing"),
        to_json(to_char(e."startAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
        to_json(to_char(e."endAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
        to_json(to_char(e."applyStartAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
        to_json(to_char(e."applyEndAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      ])::text
    FROM public."SavedItem" b JOIN public."YoungEvent" e ON e."youngId" = b."eventYoungId"
    ORDER BY b."userId", e."youngId"
    ON CONFLICT ("userId", "youngId") DO NOTHING;
$import$;
REVOKE ALL ON FUNCTION public.import_saved_memberships() FROM PUBLIC;

-- A removal through a role editor, import, client or star during rollout
-- must also retire its old row, or the final import would bring it back.
CREATE FUNCTION public.clear_legacy_favorite() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $clear$
BEGIN
  IF TG_TABLE_NAME = 'UserSectionSubscription' THEN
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
CREATE TRIGGER clear_legacy_favorite AFTER DELETE ON public."UserSectionSubscription"
  FOR EACH ROW EXECUTE FUNCTION public.clear_legacy_favorite();
CREATE TRIGGER clear_legacy_favorite AFTER DELETE ON public."UserYoungEventSubscription"
  FOR EACH ROW EXECUTE FUNCTION public.clear_legacy_favorite();

CREATE POLICY favorite_import ON public."SavedItem" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_import ON public."UserSectionSubscription" FOR INSERT TO CURRENT_USER WITH CHECK (true);
CREATE POLICY favorite_import ON public."UserYoungEventSubscription" FOR INSERT TO CURRENT_USER WITH CHECK (true);
-- ON CONFLICT also checks the proposed row against SELECT policies.
CREATE POLICY favorite_import_read ON public."UserSectionSubscription" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_import_read ON public."UserYoungEventSubscription" FOR SELECT TO CURRENT_USER USING (true);
SELECT public.import_saved_memberships();
DROP POLICY favorite_import_read ON public."UserYoungEventSubscription";
DROP POLICY favorite_import_read ON public."UserSectionSubscription";
DROP POLICY favorite_import ON public."UserYoungEventSubscription";
DROP POLICY favorite_import ON public."UserSectionSubscription";
DROP POLICY favorite_import ON public."SavedItem";

COMMIT;
