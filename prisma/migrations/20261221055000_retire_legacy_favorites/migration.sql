BEGIN;

-- Only run after the unified Worker serves all traffic. Retire the write
-- bridges in the same transaction as the checks and column removal.
DROP TRIGGER clear_legacy_favorite ON public."UserSectionSubscription";
DROP TRIGGER clear_legacy_favorite ON public."UserYoungEventSubscription";
DROP TRIGGER clear_legacy_favorite ON public."SavedItem";
DROP TRIGGER import_saved_memberships ON public."SavedItem";
DROP FUNCTION public.clear_legacy_favorite();
DROP FUNCTION public.import_saved_memberships();

-- Keep FORCE ROW LEVEL SECURITY. These migration-owner policies do not
-- survive commit. The outgoing bookmark delete bridge must be gone first.
CREATE POLICY favorite_retire ON public."SavedItem" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_retire ON public."UserSectionSubscription" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_retire ON public."UserYoungEventSubscription" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY favorite_retire_delete ON public."SavedItem" FOR DELETE TO CURRENT_USER
  USING ("sectionJwId" IS NOT NULL OR "eventYoungId" IS NOT NULL);

-- The previous migration also imported inserts from the outgoing Worker.
-- Never discard a bookmark whose owner has no corresponding membership.
DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."SavedItem" b
    WHERE b."sectionJwId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."UserSectionSubscription" u
      JOIN public."Section" s ON s.id = u."sectionId"
      WHERE u."userId" = b."userId" AND s."jwId" = b."sectionJwId"
    )
  ) OR EXISTS (
    SELECT 1 FROM public."SavedItem" b
    WHERE b."eventYoungId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public."UserYoungEventSubscription" u
      WHERE u."userId" = b."userId" AND u."youngId" = b."eventYoungId"
    )
  ) THEN
    RAISE EXCEPTION 'Cannot retire bookmarks without matching subscriptions';
  END IF;
END
$verify$;

DELETE FROM public."SavedItem"
WHERE "sectionJwId" IS NOT NULL OR "eventYoungId" IS NOT NULL;

DROP POLICY favorite_retire_delete ON public."SavedItem";
DROP POLICY favorite_retire ON public."UserYoungEventSubscription";
DROP POLICY favorite_retire ON public."UserSectionSubscription";
DROP POLICY favorite_retire ON public."SavedItem";

ALTER TABLE public."SavedItem"
  DROP CONSTRAINT "SavedItem_one_target",
  DROP COLUMN "sectionJwId",
  DROP COLUMN "eventYoungId",
  DROP COLUMN "createdSubscription",
  ADD CONSTRAINT "SavedItem_one_target" CHECK (
    num_nonnulls("courseJwId", "teacherId", "publicationId", "roomCode") = 1
  );

COMMIT;
