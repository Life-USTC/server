BEGIN;

-- Share the existing per-source delta and lock order. Ingestion can change
-- the effective type without moving the source or the revision pointer.
LOCK TABLE public."Publication" IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE public."PublicationSourceCount" ADD COLUMN news bigint NOT NULL DEFAULT 0;
ALTER TABLE public."PublicationSourceCount" ALTER COLUMN news DROP DEFAULT,
  ADD CHECK (news >= 0 AND news <= candidates);

UPDATE public."PublicationSourceCount" c SET news = n.total
FROM (
  SELECT p."sourceId", count(*) AS total
  FROM public."Publication" p
  WHERE p."publicationType" = 'news' AND p."deletedAt" IS NULL AND p."currentRevisionId" IS NOT NULL
  GROUP BY p."sourceId"
) n WHERE c."sourceId" = n."sourceId";

CREATE OR REPLACE FUNCTION public.update_publication_source_counts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  additions public."PublicationSourceCount"[];
  removals public."PublicationSourceCount"[];
  delta public."PublicationSourceCount";
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    DELETE FROM public."PublicationSourceCount";
    RETURN NULL;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    additions := ARRAY(
      SELECT (p."sourceId", count(*), count(p."publishedAt"),
              count(*) FILTER (WHERE p."publicationType" = 'news'))::public."PublicationSourceCount"
      FROM new_rows p
      WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      GROUP BY p."sourceId"
    );
  END IF;
  IF TG_OP <> 'INSERT' THEN
    removals := ARRAY(
      SELECT (p."sourceId", count(*), count(p."publishedAt"),
              count(*) FILTER (WHERE p."publicationType" = 'news'))::public."PublicationSourceCount"
      FROM old_rows p
      WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      GROUP BY p."sourceId"
    );
  END IF;

  -- Lock in source order. Apply differences to the latest locked row so
  -- concurrent ingestion never replaces a total with an old snapshot.
  FOR delta IN
    SELECT "sourceId", sum(candidates), sum(dated), sum(news)
    FROM (
      SELECT * FROM unnest(additions)
      UNION ALL
      SELECT "sourceId", -candidates, -dated, -news FROM unnest(removals)
    ) changes
    GROUP BY "sourceId"
    HAVING sum(candidates) <> 0 OR sum(dated) <> 0 OR sum(news) <> 0
    ORDER BY "sourceId"
  LOOP
    UPDATE public."PublicationSourceCount"
    SET candidates = candidates + delta.candidates, dated = dated + delta.dated,
        news = news + delta.news
    WHERE "sourceId" = delta."sourceId";
    IF NOT FOUND THEN
      INSERT INTO public."PublicationSourceCount" AS c VALUES (delta.*)
      ON CONFLICT ("sourceId") DO UPDATE
      SET candidates = c.candidates + EXCLUDED.candidates, dated = c.dated + EXCLUDED.dated,
          news = c.news + EXCLUDED.news;
    ELSIF delta.candidates < 0 THEN
      DELETE FROM public."PublicationSourceCount"
      WHERE "sourceId" = delta."sourceId" AND candidates = 0;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$fn$;

-- Count at the same snapshot as the page. Only the publication owns the
-- effective type. Subtract independently withdrawn revisions live, using
-- the unique current pointer. Directory eligibility is a separate filter.
CREATE FUNCTION public.visible_publication_counts()
RETURNS TABLE ("sourceId" text, total bigint, dated bigint, news bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' SET jit = off
BEGIN ATOMIC
  WITH hidden AS (
    SELECT p."sourceId", count(*) AS candidates, count(p."publishedAt") AS dated,
           count(*) FILTER (WHERE p."publicationType" = 'news') AS news
    FROM public."PublicationRevision" cr
    JOIN LATERAL (
      SELECT p."sourceId", p."publishedAt", p."publicationType"
      FROM public."Publication" p
      WHERE p."currentRevisionId" = cr.id
        AND public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      LIMIT 1
    ) p ON true
    WHERE cr."isTombstone" OR cr."publicationType" NOT IN ('news','notice')
    GROUP BY p."sourceId"
  )
  SELECT c."sourceId", c.candidates - coalesce(h.candidates, 0),
         c.dated - coalesce(h.dated, 0), c.news - coalesce(h.news, 0)
  FROM public."PublicationSourceCount" c
  LEFT JOIN hidden h ON h."sourceId" = c."sourceId";
END;

CREATE OR REPLACE FUNCTION public.publication_source_directory()
RETURNS TABLE (
  id text, name text, "organizationLevel" public."PublicationSourceOrganizationLevel",
  hosts text[], "publicationCount" bigint, "lastPublishedAt" timestamp
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' SET jit = off
BEGIN ATOMIC
  SELECT s.id, s.name, s."organizationLevel", s."allowedHosts",
         coalesce(c.total, 0),
         CASE WHEN c.dated > 0 THEN (
           SELECT p."publishedAt"
           FROM public."Publication" p
           JOIN public."PublicationRevision" cr ON cr.id = p."currentRevisionId"
           WHERE p."sourceId" = s.id AND p."publishedAt" IS NOT NULL
             AND public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
             AND NOT cr."isTombstone" AND cr."publicationType" IN ('news','notice')
           ORDER BY p."publishedAt" DESC LIMIT 1
         ) END
  FROM public."PublicationSource" s
  LEFT JOIN public.visible_publication_counts() c ON c."sourceId" = s.id
  WHERE s.enabled AND NOT s."discoveryOnly";
END;

REVOKE ALL ON FUNCTION public.visible_publication_counts() FROM PUBLIC;
DO $grants$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.visible_publication_counts() TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
