BEGIN;

-- Publication is rare. Serialize all changes to this small table (including
-- imports of new keys) while allowing timetable and historical reads to proceed.
CREATE FUNCTION public.lock_bus_schedule_versions()
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  LOCK TABLE public."BusScheduleVersion" IN SHARE ROW EXCLUSIVE MODE;
  RETURN EXISTS (
    SELECT 1 FROM public."User" AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')
      AND actor."isAdmin"
      AND NOT EXISTS (
        SELECT 1 FROM public."UserSuspension" AS suspension
        WHERE suspension."userId" = actor.id AND suspension."liftedAt" IS NULL
          AND (suspension."expiresAt" IS NULL OR suspension."expiresAt" > statement_timestamp())
      )
  );
END
$function$;

CREATE FUNCTION public.change_bus_schedule_version(p_id integer, p_action text)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  enabled boolean;
BEGIN
  IF NOT public.lock_bus_schedule_versions() THEN
    RETURN 'forbidden';
  END IF;
  SELECT "isEnabled" INTO enabled FROM public."BusScheduleVersion" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;
  CASE p_action
    WHEN 'activate' THEN
      UPDATE public."BusScheduleVersion"
      SET "isEnabled" = (id = p_id), "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
      WHERE "isEnabled" IS DISTINCT FROM (id = p_id);
    WHEN 'delete' THEN
      IF enabled THEN
        RETURN 'enabled';
      END IF;
      DELETE FROM public."BusScheduleVersion" WHERE id = p_id;
    ELSE
      RAISE EXCEPTION 'Invalid timetable operation' USING ERRCODE = '22023';
  END CASE;
  RETURN 'ok';
END
$function$;

REVOKE ALL ON FUNCTION
  public.lock_bus_schedule_versions(),
  public.change_bus_schedule_version(integer, text)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.lock_bus_schedule_versions(),
      public.change_bus_schedule_version(integer, text)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
