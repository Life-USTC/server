BEGIN;

-- The application serializes subscription changes and inbox refresh by owner.
-- A single DELETE can also remove several reasons from the same digest.
CREATE FUNCTION public.withdraw_school_organizer_digests() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
BEGIN
  -- Account deletion cascades to both tables. Its caller cannot read the
  -- inbox and there is no surviving owner's digest to rewrite.
  IF NOT EXISTS (
    SELECT FROM removed_favorites f JOIN public."User" u ON u.id = f."userId"
  ) THEN RETURN NULL; END IF;

  WITH removed AS (
    SELECT "userId", array_agg("sourceId") AS ids
    FROM removed_favorites GROUP BY "userId" ORDER BY "userId"
  ), affected AS MATERIALIZED (
    -- Lock unread rows in owner and notification order. Filter each scan
    -- by owner and keep the full removal array out of its sort.
    SELECT digest.*
    FROM removed r
    CROSS JOIN LATERAL (
      SELECT n.id, n."userId", n."schoolOrganizerSourceIds" AS ids
      FROM public."YoungNotification" n
      WHERE n."userId" = r."userId" AND n.kind = 'organizer_digest'
        AND n."readAt" IS NULL AND n."schoolOrganizerSourceIds" && r.ids
      ORDER BY n.id FOR UPDATE
    ) digest
  ), grouped AS (
    -- Recompute a shared set of reasons once per owner.
    SELECT "userId", ids, array_agg(id ORDER BY id) AS notifications
    FROM affected GROUP BY "userId", ids
  ), saved AS (
    SELECT f."userId", f."sourceId", COALESCE(o.name, f.name) AS name
    FROM public."UserYoungSchoolOrganizerFavorite" f
    LEFT JOIN public."YoungOrganization" o ON o."sourceId" = f."sourceId"
  ), remaining AS MATERIALIZED (
    -- Restrict each group to its original saved reasons. An empty aggregate
    -- yields NULL, which removes the digest. Identical display names share a
    -- single label while retaining each school source ID.
    SELECT unnest(a.notifications) AS id, a."userId", r.ids, r.body
    FROM grouped a
    CROSS JOIN LATERAL (
      SELECT array_agg(f."sourceId" ORDER BY f.name, f."sourceId") AS ids,
        string_agg(DISTINCT f.name, ' · ' ORDER BY f.name) AS body
      FROM saved f
      WHERE f."userId" = a."userId" AND f."sourceId" = ANY(a.ids)
    ) r
  )
  MERGE INTO public."YoungNotification" n
  USING remaining r ON n.id = r.id AND n."userId" = r."userId"
  WHEN MATCHED AND r.ids IS NULL THEN DELETE
  WHEN MATCHED THEN UPDATE SET "schoolOrganizerSourceIds" = r.ids, body = r.body;

  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.withdraw_school_organizer_digests() FROM PUBLIC;

CREATE TRIGGER withdraw_school_organizer_digests
  AFTER DELETE ON public."UserYoungSchoolOrganizerFavorite"
  REFERENCING OLD TABLE AS removed_favorites
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_school_organizer_digests();

COMMIT;
