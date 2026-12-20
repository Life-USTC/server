-- The cron plan stores the original expression and bounded, sorted fields
-- compiled by the platform. Existing rules, nextAt values and receipts stay put.
ALTER TABLE public."WorkspaceReminder"
  ADD COLUMN cron jsonb,
  DROP CONSTRAINT "WorkspaceReminder_frequency_check",
  DROP CONSTRAINT "WorkspaceReminder_check",
  ADD CONSTRAINT "WorkspaceReminder_schedule_check" CHECK (
    (frequency = 'daily' AND weekday IS NULL AND cron IS NULL) OR
    (frequency = 'weekly' AND weekday IS NOT NULL AND weekday BETWEEN 0 AND 6 AND cron IS NULL) OR
    (frequency = 'cron' AND weekday IS NULL AND cron IS NOT NULL
      AND jsonb_typeof(cron) = 'object'
      AND cron ?& ARRAY['expression','minutes','hours','days','months','weekdays','eitherDay'])
  );

-- Find the first real instant after the cursor. A bounded recovery scan
-- instead returns the last such instant at or before through_utc. Skip whole
-- months and days before considering clock fields, including for leap days.
CREATE FUNCTION public.workspace_cron_occurrence(
  plan jsonb, zone_name text, inclusive_end date, after_utc timestamp, through_utc timestamp DEFAULT NULL
) RETURNS timestamp LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  zone_id text := public.workspace_reminder_zone(zone_name);
  local_after timestamp := (after_utc AT TIME ZONE 'UTC') AT TIME ZONE zone_id;
  d date := local_after::date;
  -- One Gregorian cycle also covers leap days constrained by a weekday step.
  last_day date := least(inclusive_end, d + 146097,
    ((through_utc AT TIME ZONE 'UTC') AT TIME ZONE zone_id)::date + 1);
  fields record;
  day_matches boolean;
  weekday_matches boolean;
  h integer;
  m integer;
  wall timestamp;
  candidate timestamp;
  latest timestamp;
BEGIN
  SELECT * INTO fields FROM jsonb_to_record(plan) AS f(
    minutes integer[], hours integer[], days integer[], months integer[], weekdays integer[], "eitherDay" boolean
  );
  WHILE d <= last_day LOOP
    IF NOT (extract(month FROM d)::integer = ANY(fields.months)) THEN
      d := (date_trunc('month',d::timestamp) + interval '1 month')::date;
      CONTINUE;
    END IF;
    day_matches := extract(day FROM d)::integer = ANY(fields.days);
    weekday_matches := extract(dow FROM d)::integer = ANY(fields.weekdays);
    IF (day_matches AND weekday_matches) OR (fields."eitherDay" AND (day_matches OR weekday_matches)) THEN
      FOREACH h IN ARRAY fields.hours LOOP
        CONTINUE WHEN d = local_after::date AND h < extract(hour FROM local_after);
        FOREACH m IN ARRAY fields.minutes LOOP
          wall := d + make_time(h,m,0);
          CONTINUE WHEN wall <= local_after;
          -- Resolve local time once, at the earliest round-tripping UTC instant.
          -- Spring gaps have none. In a fold the second instant is never eligible.
          SELECT min(v.instant) INTO candidate FROM (
            SELECT (((wall + delta) AT TIME ZONE zone_id) AT TIME ZONE 'UTC') - delta AS instant
            FROM (VALUES (interval '-1 day'),(interval '0'),(interval '1 day')) offsets(delta)
          ) v WHERE ((v.instant AT TIME ZONE 'UTC') AT TIME ZONE zone_id) = wall;
          CONTINUE WHEN candidate IS NULL OR candidate <= after_utc;
          IF through_utc IS NULL THEN RETURN candidate; END IF;
          IF candidate > through_utc THEN RETURN latest; END IF;
          latest := candidate;
        END LOOP;
      END LOOP;
    END IF;
    d := d + 1;
  END LOOP;
  RETURN latest;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.workspace_cron_occurrence(jsonb,text,date,timestamp,timestamp) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.workspace_cron_occurrence(jsonb,text,date,timestamp,timestamp) TO life_ustc_runtime;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.schedule_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE now_utc timestamp := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF TG_OP='INSERT' OR NEW.timezone IS DISTINCT FROM OLD.timezone THEN
    IF NEW.timezone='Local' OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_timezone_names
      WHERE name=public.workspace_reminder_zone(NEW.timezone)
    ) THEN
      RAISE EXCEPTION 'Unknown reminder time zone' USING ERRCODE='22023';
    END IF;
  END IF;
  NEW."nextAt" := CASE
    WHEN NEW.paused THEN NULL
    WHEN NEW.cron IS NOT NULL THEN public.workspace_cron_occurrence(NEW.cron,NEW.timezone,NEW."endDate",now_utc)
    ELSE public.next_workspace_reminder(NEW.weekday,NEW."timeOfDay",NEW.timezone,NEW."endDate",now_utc)
  END;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER schedule_workspace_reminder
BEFORE INSERT OR UPDATE OF text,frequency,weekday,"timeOfDay",timezone,"endDate",paused,cron
ON public."WorkspaceReminder" FOR EACH ROW EXECUTE FUNCTION public.schedule_workspace_reminder();

CREATE OR REPLACE FUNCTION public.refresh_personal_reminders(as_of timestamp) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE='42501';
  END IF;
  DELETE FROM public."WorkspaceReminderOccurrence" WHERE "userId"=actor AND "createdAt"<=as_of-interval '30 days';
  WITH due AS MATERIALIZED (
    SELECT r.id, CASE
      WHEN r."nextAt">as_of-interval '1 minute' THEN r."nextAt"
      WHEN r.cron IS NOT NULL THEN public.workspace_cron_occurrence(r.cron,r.timezone,r."endDate",
        greatest(as_of-interval '5 minutes',r."nextAt"-interval '1 millisecond'),as_of)
      WHEN r."nextAt"<=as_of-interval '5 minutes' THEN
        public.next_workspace_reminder(r.weekday,r."timeOfDay",r.timezone,r."endDate",as_of-interval '5 minutes')
      ELSE r."nextAt" END AS fire_at
    FROM public."WorkspaceReminder" r
    WHERE r."userId"=actor AND NOT r.paused AND r."nextAt"<=as_of
    ORDER BY r.id FOR UPDATE
  ), advanced AS (
    UPDATE public."WorkspaceReminder" r SET "nextAt"=CASE
      WHEN r.cron IS NOT NULL THEN public.workspace_cron_occurrence(r.cron,r.timezone,r."endDate",as_of)
      ELSE public.next_workspace_reminder(r.weekday,r."timeOfDay",r.timezone,r."endDate",as_of) END
    FROM due WHERE r.id=due.id AND r."userId"=actor
    RETURNING r.id,r.version,r.text,due.fire_at
  )
  INSERT INTO public."WorkspaceReminderOccurrence" ("userId","reminderId",version,text,"createdAt")
  SELECT actor,id,version,text,fire_at FROM advanced WHERE fire_at<=as_of
  ON CONFLICT ("reminderId","createdAt") DO NOTHING;
END;
$$;
