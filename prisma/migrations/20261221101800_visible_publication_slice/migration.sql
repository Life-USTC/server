BEGIN;

-- Read the window from the nearer end of the ordered index. The caller
-- supplies the exact count and matching sources from the same statement.
CREATE FUNCTION public.visible_publication_slice(
  p_type public."PublicationType", p_sources text[], p_skip bigint,
  p_take integer, p_total bigint
) RETURNS TABLE (id text, "publishedAt" timestamp, "lastSeenAt" timestamp)
LANGUAGE plpgsql STABLE SECURITY INVOKER ROWS 50
SET search_path = '' SET jit = off SET plan_cache_mode = force_custom_plan
AS $fn$
DECLARE
  tail_skip bigint;
  page_rows integer;
BEGIN
  IF p_total IS NULL OR p_skip IS NULL OR p_skip < 0 OR p_skip >= p_total
     OR p_take IS NULL OR p_take NOT BETWEEN 1 AND 50 THEN
    RETURN;
  END IF;
  tail_skip := greatest(p_total - p_skip - p_take, 0);
  page_rows := least(p_take, p_total - p_skip);

  -- Specialize for the source filter and direction. Keep the offset a
  -- runtime value so a deep page does not induce a full sort. IS FALSE
  -- lets PostgreSQL hash the hidden revision IDs once when they fit, or
  -- use correlated index lookups without materializing a large NOT IN.
  RETURN QUERY
  WITH matches AS NOT MATERIALIZED (
    SELECT p.id, p."publishedAt", p."lastSeenAt"
    FROM public."Publication" p
    WHERE public.publication_candidate(p."publicationType", p."deletedAt", p."currentRevisionId")
      AND (p_type IS NULL OR p."publicationType" = p_type)
      AND (p_sources IS NULL OR p."sourceId" = ANY(p_sources))
      AND EXISTS (
        SELECT 1 FROM public."PublicationRevision" cr
        WHERE cr.id = p."currentRevisionId"
          AND (cr."isTombstone" OR cr."publicationType" NOT IN ('news','notice'))
      ) IS FALSE
  )
  (SELECT m.* FROM matches m WHERE p_skip < tail_skip
   ORDER BY m."publishedAt" DESC NULLS LAST, m."lastSeenAt" DESC, m.id
   LIMIT page_rows OFFSET (SELECT p_skip))
  UNION ALL
  (SELECT m.* FROM matches m WHERE p_skip >= tail_skip
   ORDER BY m."publishedAt" ASC NULLS FIRST, m."lastSeenAt", m.id DESC
   LIMIT page_rows OFFSET (SELECT tail_skip));
END;
$fn$;

REVOKE ALL ON FUNCTION public.visible_publication_slice(public."PublicationType", text[], bigint, integer, bigint) FROM PUBLIC;
DO $grants$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.visible_publication_slice(public."PublicationType", text[], bigint, integer, bigint)
      TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
