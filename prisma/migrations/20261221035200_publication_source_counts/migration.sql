BEGIN;

-- Only cache eligibility owned by Publication. The current revision can be
-- edited or withdrawn independently, so every read still checks it live.
CREATE TABLE public."PublicationSourceCount" (
  "sourceId" text PRIMARY KEY,
  candidates bigint NOT NULL,
  dated bigint NOT NULL,
  CHECK (dated >= 0 AND candidates >= dated)
);
REVOKE ALL ON public."PublicationSourceCount" FROM PUBLIC;
ALTER TABLE public."PublicationSourceCount" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.publication_candidate(
  kind public."PublicationType", deleted timestamp, revision text
) RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN deleted IS NULL AND kind IN ('news','notice') AND revision IS NOT NULL;

-- Transition tables keep one adjustment per affected source, even for
-- bulk pointer updates. No statistics row survives its last candidate.
CREATE FUNCTION public.update_publication_source_counts() RETURNS trigger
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
      SELECT (p."sourceId", count(*), count(p."publishedAt"))::public."PublicationSourceCount"
      FROM new_rows p
      WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      GROUP BY p."sourceId"
    );
  END IF;
  IF TG_OP <> 'INSERT' THEN
    removals := ARRAY(
      SELECT (p."sourceId", count(*), count(p."publishedAt"))::public."PublicationSourceCount"
      FROM old_rows p
      WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      GROUP BY p."sourceId"
    );
  END IF;

  -- Lock in source order. Apply differences to the latest locked row so
  -- concurrent ingestion never replaces a total with an old snapshot.
  FOR delta IN
    SELECT "sourceId", sum(candidates), sum(dated)
    FROM (
      SELECT * FROM unnest(additions)
      UNION ALL
      SELECT "sourceId", -candidates, -dated FROM unnest(removals)
    ) changes
    GROUP BY "sourceId"
    HAVING sum(candidates) <> 0 OR sum(dated) <> 0
    ORDER BY "sourceId"
  LOOP
    UPDATE public."PublicationSourceCount"
    SET candidates = candidates + delta.candidates, dated = dated + delta.dated
    WHERE "sourceId" = delta."sourceId";
    IF NOT FOUND THEN
      INSERT INTO public."PublicationSourceCount" AS c VALUES (delta.*)
      ON CONFLICT ("sourceId") DO UPDATE
      SET candidates = c.candidates + EXCLUDED.candidates, dated = c.dated + EXCLUDED.dated;
    ELSIF delta.candidates < 0 THEN
      DELETE FROM public."PublicationSourceCount"
      WHERE "sourceId" = delta."sourceId" AND candidates = 0;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$fn$;

-- Acquire the trigger's write barrier before taking the backfill snapshot.
CREATE TRIGGER publication_source_insert AFTER INSERT ON public."Publication"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.update_publication_source_counts();
CREATE TRIGGER publication_source_update AFTER UPDATE ON public."Publication"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.update_publication_source_counts();
CREATE TRIGGER publication_source_delete AFTER DELETE ON public."Publication"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.update_publication_source_counts();
CREATE TRIGGER publication_source_truncate AFTER TRUNCATE ON public."Publication"
  FOR EACH STATEMENT EXECUTE FUNCTION public.update_publication_source_counts();

INSERT INTO public."PublicationSourceCount"
SELECT p."sourceId", count(*), count(p."publishedAt")
FROM public."Publication" p
WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
GROUP BY p."sourceId";

-- With restricted table statistics the hidden revision estimate can trigger
-- expensive compilation. Scope the setting to this one read. Keep the lookup
-- per hidden revision bounded by the unique current pointer, even for dense
-- historical withdrawals.
CREATE FUNCTION public.publication_source_directory()
RETURNS TABLE (
  id text, name text, "organizationLevel" public."PublicationSourceOrganizationLevel",
  hosts text[], "publicationCount" bigint, "lastPublishedAt" timestamp
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' SET jit = off
BEGIN ATOMIC
  WITH hidden AS (
    SELECT p."sourceId", count(*) AS candidates, count(p."publishedAt") AS dated
    FROM public."PublicationRevision" cr
    JOIN LATERAL (
      SELECT p."sourceId", p."publishedAt"
      FROM public."Publication" p
      WHERE p."currentRevisionId" = cr.id
        AND public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      LIMIT 1
    ) p ON true
    WHERE cr."isTombstone" OR cr."publicationType" NOT IN ('news','notice')
    GROUP BY p."sourceId"
  )
  SELECT s.id, s.name, s."organizationLevel", s."allowedHosts",
         coalesce(c.candidates, 0) - coalesce(h.candidates, 0),
         CASE WHEN c.dated > coalesce(h.dated, 0) THEN (
           SELECT p."publishedAt"
           FROM public."Publication" p
           JOIN public."PublicationRevision" cr ON cr.id = p."currentRevisionId"
           WHERE p."sourceId" = s.id AND p."publishedAt" IS NOT NULL
             AND public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
             AND NOT cr."isTombstone" AND cr."publicationType" IN ('news','notice')
           ORDER BY p."publishedAt" DESC LIMIT 1
         ) END
  FROM public."PublicationSource" s
  LEFT JOIN public."PublicationSourceCount" c ON c."sourceId" = s.id
  LEFT JOIN hidden h ON h."sourceId" = s.id
  WHERE s.enabled AND NOT s."discoveryOnly";
END;

REVOKE ALL ON FUNCTION public.publication_candidate(public."PublicationType", timestamp, text),
  public.update_publication_source_counts(), public.publication_source_directory() FROM PUBLIC;
DO $grants$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT ON public."PublicationSourceCount" TO life_ustc_runtime;
    CREATE POLICY "PublicationSourceCount_read" ON public."PublicationSourceCount"
      FOR SELECT TO life_ustc_runtime USING (true);
    GRANT EXECUTE ON FUNCTION public.publication_candidate(public."PublicationType", timestamp, text),
      public.publication_source_directory() TO life_ustc_runtime;
  END IF;
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."PublicationSourceCount" TO life_ustc_function_owner;
    CREATE POLICY "PublicationSourceCount_write" ON public."PublicationSourceCount"
      FOR ALL TO life_ustc_function_owner USING (true) WITH CHECK (true);
    GRANT EXECUTE ON FUNCTION public.publication_candidate(public."PublicationType", timestamp, text)
      TO life_ustc_function_owner;
    ALTER FUNCTION public.update_publication_source_counts() OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.update_publication_source_counts() FROM life_ustc_function_owner;
  END IF;
END
$grants$;

COMMIT;
