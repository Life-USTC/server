BEGIN;

-- These IANA links also spell PostgreSQL fixed-offset abbreviations.
-- https://data.iana.org/time-zones/tzdb/backward
-- Keep the supplied name on the rule for display and create-request retries.
CREATE FUNCTION public.workspace_reminder_zone(zone_name text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE zone_name
    WHEN 'CET' THEN 'Europe/Brussels'
    WHEN 'MET' THEN 'Europe/Brussels'
    WHEN 'EET' THEN 'Europe/Athens'
    WHEN 'WET' THEN 'Europe/Lisbon'
    ELSE zone_name
  END;
$$;
REVOKE EXECUTE ON FUNCTION public.workspace_reminder_zone(text) FROM PUBLIC;
DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.workspace_reminder_zone(text) TO life_ustc_runtime;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.next_workspace_reminder(
  repeat_day integer, local_clock text, zone_name text, inclusive_end date, after_utc timestamp
) RETURNS timestamp LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH zone AS (
    SELECT public.workspace_reminder_zone(zone_name) AS name
  ), dates AS (
    SELECT ((after_utc AT TIME ZONE 'UTC') AT TIME ZONE zone.name)::date + n AS day, zone.name
    FROM zone CROSS JOIN generate_series(0,14) AS days(n)
  ), wall AS (
    SELECT name, day + local_clock::time AS local_time FROM dates
    WHERE (repeat_day IS NULL OR extract(dow FROM day)=repeat_day)
      AND (inclusive_end IS NULL OR day<=inclusive_end)
  ), candidates AS (
    SELECT name, local_time,
      (((local_time + shift) AT TIME ZONE name) AT TIME ZONE 'UTC') - shift AS instant
    FROM wall CROSS JOIN (VALUES (interval '-1 day'),(interval '0'),(interval '1 day')) offsets(shift)
  ), first_instant AS (
    SELECT min(instant) AS instant FROM candidates
    WHERE ((instant AT TIME ZONE 'UTC') AT TIME ZONE name)=local_time
    GROUP BY local_time
  )
  SELECT min(instant) FROM first_instant WHERE instant>after_utc;
$$;

CREATE OR REPLACE FUNCTION public.schedule_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.timezone IS DISTINCT FROM OLD.timezone THEN
    IF NEW.timezone='Local' OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_timezone_names
      WHERE name=public.workspace_reminder_zone(NEW.timezone)
    ) THEN
      RAISE EXCEPTION 'Unknown reminder time zone' USING ERRCODE='22023';
    END IF;
  END IF;
  NEW."nextAt" := CASE WHEN NOT NEW.paused THEN public.next_workspace_reminder(
    NEW.weekday,NEW."timeOfDay",NEW.timezone,NEW."endDate",clock_timestamp() AT TIME ZONE 'UTC') END;
  RETURN NEW;
END;
$$;

-- Reschedule only affected active rules. Retain the normal five-minute
-- recovery window for already due reminders. Never backfill a future rule.
-- A temporary migrator-only policy keeps FORCE ROW LEVEL SECURITY in place.
CREATE POLICY reminder_zone_repair ON public."WorkspaceReminder" FOR ALL TO CURRENT_USER
  USING (timezone <> public.workspace_reminder_zone(timezone))
  WITH CHECK (timezone <> public.workspace_reminder_zone(timezone));
WITH cutoff AS (SELECT statement_timestamp() AT TIME ZONE 'UTC' AS now_utc)
UPDATE public."WorkspaceReminder" r
SET "nextAt"=public.next_workspace_reminder(
  r.weekday, r."timeOfDay", r.timezone, r."endDate",
  CASE WHEN r."nextAt" <= cutoff.now_utc THEN cutoff.now_utc - interval '5 minutes'
       ELSE cutoff.now_utc END)
FROM cutoff
WHERE NOT r.paused AND r."nextAt" IS NOT NULL
  AND r.timezone <> public.workspace_reminder_zone(r.timezone);
DROP POLICY reminder_zone_repair ON public."WorkspaceReminder";

COMMIT;
