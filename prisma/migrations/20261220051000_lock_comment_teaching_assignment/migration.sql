BEGIN;

-- The importer deletes the assignment before retiring its discussion target.
-- Lock precisely that pair until the comment and its audit entry commit.
CREATE FUNCTION public.lock_comment_section_assignment(p_section_id integer, p_teacher_id integer)
RETURNS TABLE ("sectionId" integer)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT assignment."A"
  FROM public."_SectionTeachers" AS assignment
  WHERE assignment."A" = p_section_id AND assignment."B" = p_teacher_id
    AND EXISTS (
      SELECT 1 FROM public."User" AS actor
      WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')
        AND NOT EXISTS (
          SELECT 1 FROM public."UserSuspension" AS suspension
          WHERE suspension."userId" = actor.id
            AND suspension."liftedAt" IS NULL
            AND (suspension."expiresAt" IS NULL OR suspension."expiresAt" > CURRENT_TIMESTAMP)
        )
    )
  FOR KEY SHARE OF assignment;
$function$;

REVOKE ALL ON FUNCTION public.lock_comment_section_assignment(integer, integer) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    -- PostgreSQL requires UPDATE on a column for a locking SELECT.
    GRANT SELECT ("A", "B"), UPDATE ("A") ON public."_SectionTeachers" TO life_ustc_function_owner;
    ALTER FUNCTION public.lock_comment_section_assignment(integer, integer) OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.lock_comment_section_assignment(integer, integer) FROM life_ustc_function_owner;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.lock_comment_section_assignment(integer, integer) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
