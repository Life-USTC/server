BEGIN;

-- Reuse the recipient reader's existing userId-only privileges. Both
-- organizer tables feed the same collection. A followed event is not a
-- direct favorite, and one account can own records in several collections.
CREATE FUNCTION public.favorite_usage()
RETURNS TABLE (kind text, items bigint, owners bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH favorites AS (
    SELECT 'section' AS kind, "userId" FROM public."UserSectionSubscription"
    UNION ALL SELECT 'event', "userId" FROM public."UserYoungEventSubscription"
    UNION ALL SELECT 'organizer', "userId" FROM public."UserYoungOrganizerSubscription"
    UNION ALL SELECT 'organizer', "userId" FROM public."UserYoungSchoolOrganizerFavorite"
  )
  SELECT coalesce(k.kind, 'all'), count(f."userId"), count(DISTINCT f."userId")
  FROM (VALUES ('section'), ('event'), ('organizer')) AS k(kind)
  LEFT JOIN favorites f USING (kind)
  GROUP BY GROUPING SETS ((k.kind), ());
$$;

REVOKE ALL ON FUNCTION public.favorite_usage() FROM PUBLIC;
DO $grants$
BEGIN
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    ALTER FUNCTION public.favorite_usage() OWNER TO life_ustc_function_owner;
  END IF;
  IF to_regrole('life_ustc_maintenance_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.favorite_usage() TO life_ustc_maintenance_runtime;
  END IF;
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.favorite_usage() FROM life_ustc_function_owner;
  END IF;
END
$grants$;

COMMIT;
