BEGIN;

-- Keep favorite_usage() callable by the outgoing Worker until the new release is live.
-- Target keys and owner identifiers never leave this aggregate.
CREATE FUNCTION public.favorite_object_usage()
RETURNS TABLE (kind text, items bigint, owners bigint, targets bigint, courses bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH favorites(kind, owner_id, target, course) AS (
    SELECT CASE WHEN b."courseJwId" IS NOT NULL THEN 'course'
                WHEN b."teacherId" IS NOT NULL THEN 'teacher'
                WHEN b."publicationId" IS NOT NULL THEN 'publication'
                ELSE 'room' END,
           b."userId",
           coalesce(b."courseJwId"::text, b."teacherId"::text, b."publicationId", b."roomCode"),
           b."courseJwId"
    FROM public."SavedItem" b
    UNION ALL
    SELECT 'section', u."userId", u."sectionId"::text, c."jwId"
    FROM public."UserSectionSubscription" u
    JOIN public."Section" s ON s.id = u."sectionId"
    JOIN public."Course" c ON c.id = s."courseId"
    UNION ALL
    SELECT 'event', "userId", "youngId", NULL FROM public."UserYoungEventSubscription"
    UNION ALL
    SELECT 'organizer', "userId", 'event:' || "organizerId", NULL FROM public."UserYoungOrganizerSubscription"
    UNION ALL
    SELECT 'organizer', "userId", 'school:' || "sourceId", NULL FROM public."UserYoungSchoolOrganizerFavorite"
  )
  SELECT coalesce(k.kind, 'all'), count(f.owner_id), count(DISTINCT f.owner_id),
         count(DISTINCT (k.kind, f.target)) FILTER (WHERE f.target IS NOT NULL),
         count(DISTINCT f.course)
  FROM (VALUES ('course'), ('section'), ('teacher'), ('publication'), ('room'), ('event'), ('organizer')) k(kind)
  LEFT JOIN favorites f USING (kind)
  GROUP BY GROUPING SETS ((k.kind), ());
$$;

REVOKE ALL ON FUNCTION public.favorite_object_usage() FROM PUBLIC;
-- On a clean database the bootstrap creates the roles and installs the same grants.
DO $grants$
BEGIN
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    GRANT SELECT ("userId", "courseJwId", "teacherId", "publicationId", "roomCode")
      ON public."SavedItem" TO life_ustc_function_owner;
    GRANT SELECT ("id", "courseId") ON public."Section" TO life_ustc_function_owner;
    GRANT SELECT ("id", "jwId") ON public."Course" TO life_ustc_function_owner;
    GRANT SELECT ("youngId") ON public."UserYoungEventSubscription" TO life_ustc_function_owner;
    GRANT SELECT ("organizerId") ON public."UserYoungOrganizerSubscription" TO life_ustc_function_owner;
    GRANT SELECT ("sourceId") ON public."UserYoungSchoolOrganizerFavorite" TO life_ustc_function_owner;
    CREATE POLICY "SavedItem_usage" ON public."SavedItem"
      FOR SELECT TO life_ustc_function_owner USING (true);
    ALTER FUNCTION public.favorite_object_usage() OWNER TO life_ustc_function_owner;
  END IF;
  IF to_regrole('life_ustc_maintenance_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.favorite_object_usage() TO life_ustc_maintenance_runtime;
  END IF;
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.favorite_object_usage() FROM life_ustc_function_owner;
  END IF;
END
$grants$;

COMMIT;
