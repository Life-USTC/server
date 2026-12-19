BEGIN;

-- All stored clocks are UTC timestamp(3). Only the schedule and exam sources
-- combine an Asia/Shanghai calendar date with a local HHMM integer.
CREATE FUNCTION public.campus_time_utc(day date, hhmm integer) RETURNS timestamp
LANGUAGE sql STABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
  SELECT CASE WHEN hhmm BETWEEN 0 AND 2359 AND hhmm % 100 < 60 THEN
    ((day + make_interval(hours => hhmm / 100, mins => hhmm % 100)) AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'UTC'
  END;
$$;

CREATE FUNCTION public.campus_reminder_lead(kind text) RETURNS interval
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = '' AS $$
  SELECT CASE kind
    WHEN 'class_start' THEN interval '30 minutes'
    WHEN 'exam_start' THEN interval '24 hours'
    WHEN 'homework_due' THEN interval '24 hours'
    WHEN 'todo_due' THEN interval '24 hours'
  END;
$$;

-- Use the same window for recipient discovery, the owner's refresh, and
-- checking whether a change covered the countdown at its original revision.
CREATE OR REPLACE FUNCTION public.list_workspace_notification_recipients(
  after_id text, batch_size integer, as_of timestamp
) RETURNS TABLE (id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH clock AS (
    SELECT (as_of AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai' AS local_time
  ), due_sections AS (
    SELECT s."sectionId" FROM public."Schedule" s CROSS JOIN clock
      WHERE s.date BETWEEN local_time::date AND (local_time + public.campus_reminder_lead('class_start'))::date
        AND public.campus_time_utc(s.date, s."startTime") > as_of
        AND public.campus_time_utc(s.date, s."startTime") <= as_of + public.campus_reminder_lead('class_start')
    UNION SELECT e."sectionId" FROM public."Exam" e CROSS JOIN clock
      WHERE e."examDate" BETWEEN local_time::date AND (local_time + public.campus_reminder_lead('exam_start'))::date
        AND public.campus_time_utc(e."examDate", e."startTime") > as_of
        AND public.campus_time_utc(e."examDate", e."startTime") <= as_of + public.campus_reminder_lead('exam_start')
    UNION SELECT h."sectionId" FROM public."Homework" h
      WHERE h."deletedAt" IS NULL AND h."submissionDueAt" > as_of
        AND h."submissionDueAt" <= as_of + public.campus_reminder_lead('homework_due')
  )
  SELECT recipients."userId" FROM (
    SELECT "userId" FROM public."UserYoungEventSubscription"
    UNION SELECT "userId" FROM public."UserYoungOrganizerSubscription"
    UNION SELECT "userId" FROM public."UserYoungSchoolOrganizerFavorite"
    UNION SELECT f."userId" FROM public."UserSectionSubscription" f JOIN due_sections USING ("sectionId")
    UNION SELECT c."userId" FROM public."NotificationCursor" c
      JOIN public."NotificationWatch" w USING (topic, entity)
      WHERE c.revision < w.revision
    UNION SELECT "userId" FROM public."Todo"
      WHERE NOT completed AND "dueAt" > as_of AND "dueAt" <= as_of + public.campus_reminder_lead('todo_due')
  ) recipients WHERE after_id IS NULL OR recipients."userId" > after_id
  ORDER BY recipients."userId" LIMIT LEAST(GREATEST(batch_size, 1), 100);
$$;

CREATE FUNCTION public.campus_reminder_candidates(as_of timestamp)
RETURNS TABLE(kind text, id text, key text, section text, title text, date text,
              start integer, "end" integer, "startsAt" timestamp, place text, "roomCode" text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH viewer AS (
    SELECT NULLIF(current_setting('app.user_id', true),'') AS owner_id,
      (as_of AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai' AS local_time
  ), active AS MATERIALIZED (
    SELECT s.id, f.kind, v.local_time FROM public."UserSectionSubscription" f
    JOIN public."Section" s ON s.id=f."sectionId" CROSS JOIN viewer v
    WHERE f."userId"=v.owner_id AND s."retiredAt" IS NULL
  ), slots AS (
    SELECT 'class_start' AS kind, a.id::text AS id, a.id::text AS key, a.id::text AS section,
      NULL::text AS title, s.date::text AS date, s."startTime" AS start, s."endTime" AS "end",
      public.campus_time_utc(s.date,s."startTime") AS instant,
      coalesce(nullif(trim(s."customPlace"),''),concat_ws(' ', p."nameCn", b."nameCn", r."nameCn")) AS place,
      CASE WHEN nullif(trim(s."customPlace"),'') IS NULL THEN r.code END AS "roomCode"
    FROM active a JOIN public."Schedule" s ON s."sectionId"=a.id
    LEFT JOIN public."Room" r ON r.id=s."roomId"
    LEFT JOIN public."Building" b ON b.id=r."buildingId"
    LEFT JOIN public."Campus" p ON p.id=b."campusId"
    WHERE s.date BETWEEN a.local_time::date AND (a.local_time + public.campus_reminder_lead('class_start'))::date
    UNION ALL
    SELECT 'exam_start', e.id::text, e."jwId"::text, a.id::text, NULL, e."examDate"::text,
      e."startTime", e."endTime", public.campus_time_utc(e."examDate",e."startTime"),
      (SELECT string_agg(DISTINCT trim(r.room),'、' ORDER BY trim(r.room))
       FROM public."ExamRoom" r WHERE r."examId"=e.id AND trim(r.room)<>''), NULL
    FROM active a JOIN public."Exam" e ON e."sectionId"=a.id
    WHERE e."examDate" BETWEEN a.local_time::date AND (a.local_time + public.campus_reminder_lead('exam_start'))::date
  )
  SELECT * FROM slots x WHERE x.instant>as_of AND x.instant<=as_of+public.campus_reminder_lead(x.kind)
  UNION ALL
  SELECT 'homework_due', h.id, h.id, a.id::text, h.title, NULL, NULL, NULL, h."submissionDueAt", NULL, NULL
  FROM active a JOIN public."Homework" h ON h."sectionId"=a.id CROSS JOIN viewer v
  WHERE h."deletedAt" IS NULL AND a.kind::text<>'teaching_assistant'
    AND h."submissionDueAt">as_of AND h."submissionDueAt"<=as_of+public.campus_reminder_lead('homework_due')
    AND NOT EXISTS (SELECT 1 FROM public."HomeworkCompletion" x WHERE x."userId"=v.owner_id AND x."homeworkId"=h.id)
  UNION ALL
  SELECT 'todo_due', t.id, t.id, NULL, t.title, NULL, NULL, NULL, t."dueAt", NULL, NULL
  FROM public."Todo" t CROSS JOIN viewer v WHERE t."userId"=v.owner_id AND NOT t.completed
    AND t."dueAt">as_of AND t."dueAt"<=as_of+public.campus_reminder_lead('todo_due')
  ORDER BY 1,2,7,10;
$$;

-- Keep historical IDs and read receipts. Only revoke pending reminders that
-- are no longer applicable. A registration may close without an event edit.
CREATE FUNCTION public.refresh_young_reminders(as_of timestamp) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor text := nullif(current_setting('app.user_id',true),'');
  day_end timestamp := (date_trunc('day',(as_of AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai')
                        AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'UTC';
  day_start timestamp := day_end - interval '1 day';
  next_sweep timestamp := day_end + interval '1 day 10 minutes';
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE='42501';
  END IF;
  WITH events AS (
    SELECT s.id AS favorite, s."createdAt" AS saved, s."remindSignup", s."remindDeadline", s."remindStart",
           e."youngId", e.name, e."applyStartAt", e."applyEndAt", e."startAt",
           e."requiresSignup" IS DISTINCT FROM false AND e."signupStatusCode" IS DISTINCT FROM '28'
            AND e.status IS DISTINCT FROM '报名已结束'
            AND (e."endAt" IS NULL OR e."endAt">as_of OR e."startAt">e."endAt") AS signup
    FROM public."UserYoungEventSubscription" s JOIN public."YoungEvent" e ON e."youngId"=s."youngId"
    WHERE s."userId"=actor AND NOT e."sourceMissing"
  ), due AS MATERIALIZED (
    SELECT e."youngId", e.name, r.kind, r.body, r.expires,
      e.favorite || ':' || r.kind || ':' || to_char(r.at_time,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS key
    FROM events e CROSS JOIN LATERAL (VALUES
      ('signup_open', e.signup AND e."remindSignup" AND e."applyStartAt">=e.saved, e."applyStartAt",
       interval '0', coalesce(e."applyEndAt",e."applyStartAt"+interval '1 day'), '报名已开始 / Registration opened'),
      ('signup_deadline', e.signup AND e."remindDeadline", e."applyEndAt",
       interval '24 hours', e."applyEndAt", '报名即将截止 / Registration closes soon'),
      ('event_start', e."remindStart", e."startAt",
       interval '1 hour', e."startAt", '活动即将开始 / Event starts soon')
    ) AS r(kind,enabled,at_time,lead_time,expires,body)
    WHERE r.enabled AND r.at_time<=as_of+r.lead_time AND r.expires>as_of
  ), withdrawn AS (
    DELETE FROM public."YoungNotification" n WHERE n."userId"=actor AND n."readAt" IS NULL
      AND n.kind IN ('signup_open','signup_deadline','event_start')
      AND n."expiresAt">as_of AND NOT EXISTS (SELECT 1 FROM due d WHERE d.key=n."dedupeKey")
  )
  INSERT INTO public."YoungNotification" AS n (id,"userId","youngId",kind,title,body,"dedupeKey","createdAt","expiresAt")
  SELECT gen_random_uuid()::text,actor,d."youngId",d.kind,d.name,d.body,d.key,as_of,d.expires FROM due d
  ON CONFLICT ("userId","dedupeKey") DO UPDATE SET title=EXCLUDED.title,"expiresAt"=EXCLUDED."expiresAt"
    WHERE n."readAt" IS NULL AND (n.title,n."expiresAt") IS DISTINCT FROM (EXCLUDED.title,EXCLUDED."expiresAt");

  -- A same-day announcement covers tomorrow's digest when waiting for the
  -- next daily window could miss the event or its application deadline.
  WITH legacy AS (
    SELECT "organizerId", "createdAt" FROM public."UserYoungOrganizerSubscription"
    WHERE "userId" = actor
  ), school_favorites AS (
    SELECT f."sourceId", f."createdAt", COALESCE(o.name, f.name) AS name
    FROM public."UserYoungSchoolOrganizerFavorite" f
    LEFT JOIN public."YoungOrganization" o ON o."sourceId" = f."sourceId"
    WHERE f."userId" = actor
  ), eligible_events AS (
    SELECT id, "youngId", name, "startAt", "departmentId", "organizerId", "createdAt",
           "createdAt" >= day_end AS early
    FROM public."YoungEvent"
    WHERE (EXISTS (SELECT 1 FROM school_favorites) OR EXISTS (SELECT 1 FROM legacy))
      AND "createdAt" >= day_start AND "createdAt" <= as_of
      AND NOT "sourceMissing" AND "startAt" >= as_of
      AND ("createdAt" < day_end OR "startAt" <= next_sweep
        OR ("requiresSignup" IS DISTINCT FROM false
            AND "signupStatusCode" IS DISTINCT FROM '28' AND status IS DISTINCT FROM '报名已结束'
            AND "applyEndAt" > as_of AND "applyEndAt" <= next_sweep))
  ), school_matches AS (
    SELECT e."youngId", e.name, f."sourceId", f.name AS organizer
    FROM school_favorites f
    JOIN public."YoungEventOrganizationMember" m ON m."organizationSourceId" = f."sourceId"
    JOIN eligible_events e ON e.id = m."eventId" AND e."createdAt" > f."createdAt"
    UNION
    SELECT e."youngId", e.name, f."sourceId", f.name AS organizer
    FROM school_favorites f
    JOIN eligible_events e ON e."departmentId" = f."sourceId" AND e."createdAt" > f."createdAt"
    WHERE NOT EXISTS (
      SELECT 1 FROM public."YoungEventOrganizationMember" m
      WHERE m."eventId" = e.id AND m.role = 'organizing_unit'
    )
  ), legacy_matches AS (
    SELECT e.* FROM legacy f JOIN eligible_events e ON e."organizerId" = f."organizerId"
    WHERE e."createdAt" > f."createdAt" AND NOT EXISTS (
      SELECT 1 FROM public."YoungNotification" n
      WHERE n."userId" = actor AND n.kind = 'organizer_digest' AND n."youngId" = e."youngId"
    )
  ), ranked AS (
    SELECT e."organizerId", e.name, row_number() OVER (
      PARTITION BY e."organizerId" ORDER BY e."startAt", e."youngId"
    ) AS position
    FROM legacy_matches e WHERE NOT e.early
  ), digests AS (
    SELECT r."organizerId", NULL AS "youngId", o.name AS title, count(*) AS total,
           array_agg(r.name ORDER BY r.position) FILTER (WHERE r.position <= 10) AS names,
           ARRAY[]::text[] AS "schoolOrganizerSourceIds"
    FROM ranked r
    JOIN public."YoungOrganizer" o ON o.id = r."organizerId"
    GROUP BY r."organizerId", o.name
    UNION ALL
    SELECT e."organizerId", e."youngId", e.name, 1, ARRAY[o.name], ARRAY[]::text[]
    FROM legacy_matches e JOIN public."YoungOrganizer" o ON o.id = e."organizerId"
    WHERE e.early AND NOT EXISTS (SELECT 1 FROM school_matches m WHERE m."youngId"=e."youngId")
    UNION ALL
    SELECT NULL, "youngId", name, count(*),
           array_agg(DISTINCT organizer ORDER BY organizer),
           array_agg(DISTINCT "sourceId" ORDER BY "sourceId")
    FROM school_matches
    GROUP BY "youngId", name
  )
  INSERT INTO public."YoungNotification" (id,"userId","organizerId","youngId",kind,title,body,
    "dedupeKey","schoolOrganizerSourceIds","createdAt")
  SELECT gen_random_uuid()::text,actor,d."organizerId",d."youngId",'organizer_digest',d.title,
    CASE WHEN d."youngId" IS NOT NULL THEN array_to_string(d.names,' · ')
      ELSE d.total || ' 个新活动 / new events: ' || array_to_string(d.names,' · ')
        || CASE WHEN d.total>cardinality(d.names) THEN ' …' ELSE '' END END,
    CASE WHEN d."youngId" IS NULL THEN 'organizer:' || d."organizerId" || ':' || to_char(day_start,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
         WHEN d."organizerId" IS NOT NULL THEN 'organizer-event:' || d."organizerId" || ':' || d."youngId"
         ELSE 'school-organizer:' || d."youngId" END,
    d."schoolOrganizerSourceIds",as_of
  FROM digests d
  ON CONFLICT ("userId","dedupeKey") DO NOTHING;
END;
$$;

CREATE TABLE public."NotificationPreference" (
  "userId" text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  channel text NOT NULL CHECK (channel IN ('inbox','qq','ios')),
  categories text[] NOT NULL CHECK (categories <@ ARRAY['class','exam','homework','todo','young','changes','recurring']),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  "changesSince" timestamp(3),
  PRIMARY KEY ("userId", channel)
);

CREATE TABLE public."WorkspaceReminder" (
  id serial PRIMARY KEY,
  "userId" text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "requestId" uuid NOT NULL DEFAULT gen_random_uuid(),
  text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 500),
  frequency text NOT NULL CHECK (frequency IN ('daily','weekly')),
  weekday integer,
  "timeOfDay" text NOT NULL CHECK ("timeOfDay" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL,
  "endDate" date,
  paused boolean NOT NULL DEFAULT false,
  "nextAt" timestamp(3),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK ((frequency='daily' AND weekday IS NULL)
    OR (frequency='weekly' AND weekday IS NOT NULL AND weekday BETWEEN 0 AND 6)),
  UNIQUE ("userId","requestId"),
  UNIQUE ("userId",id)
);
CREATE INDEX "WorkspaceReminder_nextAt_userId_idx" ON public."WorkspaceReminder"("nextAt","userId");

-- Keep private text separate from campus notifications. A client granted
-- the pre-existing campus inbox scope must never read personal rules.
CREATE TABLE public."WorkspaceReminderOccurrence" (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId" text NOT NULL,
  "reminderId" integer NOT NULL,
  version integer NOT NULL,
  text text NOT NULL,
  "createdAt" timestamp(3) NOT NULL,
  "readAt" timestamp(3),
  UNIQUE ("reminderId","createdAt"),
  FOREIGN KEY ("userId","reminderId") REFERENCES public."WorkspaceReminder"("userId",id)
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "WorkspaceReminderOccurrence_userId_createdAt_idx" ON public."WorkspaceReminderOccurrence"("userId","createdAt");
CREATE INDEX "WorkspaceReminderOccurrence_createdAt_idx" ON public."WorkspaceReminderOccurrence"("createdAt");

DO $$
DECLARE tab text;
BEGIN
  FOREACH tab IN ARRAY ARRAY['NotificationPreference','WorkspaceReminder','WorkspaceReminderOccurrence'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',tab);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL
      USING ("userId" = NULLIF(current_setting(''app.user_id'',true),''''))
      WITH CHECK ("userId" = NULLIF(current_setting(''app.user_id'',true),''''))',tab||'_owner_isolation',tab);
  END LOOP;
END;
$$;

-- Resolve the wall clock against offsets on either side of a transition.
-- A gap has no round trip. A fold uses its first UTC instant, even if that
-- instant has already passed. Two weeks cover a skipped weekly occurrence.
CREATE FUNCTION public.next_workspace_reminder(
  repeat_day integer, local_clock text, zone_name text, inclusive_end date, after_utc timestamp
) RETURNS timestamp LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH dates AS (
    SELECT ((after_utc AT TIME ZONE 'UTC') AT TIME ZONE zone_name)::date + n AS day
    FROM generate_series(0,14) AS days(n)
  ), wall AS (
    SELECT day + local_clock::time AS local_time FROM dates
    WHERE (repeat_day IS NULL OR extract(dow FROM day)=repeat_day)
      AND (inclusive_end IS NULL OR day<=inclusive_end)
  ), candidates AS (
    SELECT local_time,
      (((local_time + shift) AT TIME ZONE zone_name) AT TIME ZONE 'UTC') - shift AS instant
    FROM wall CROSS JOIN (VALUES (interval '-1 day'),(interval '0'),(interval '1 day')) offsets(shift)
  ), first_instant AS (
    SELECT min(instant) AS instant FROM candidates
    WHERE ((instant AT TIME ZONE 'UTC') AT TIME ZONE zone_name)=local_time
    GROUP BY local_time
  )
  SELECT min(instant) FROM first_instant WHERE instant>after_utc;
$$;

CREATE FUNCTION public.schedule_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.timezone IS DISTINCT FROM OLD.timezone THEN
    IF NEW.timezone='Local' OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=NEW.timezone) THEN
      RAISE EXCEPTION 'Unknown reminder time zone' USING ERRCODE='22023';
    END IF;
  END IF;
  NEW."nextAt" := CASE WHEN NOT NEW.paused THEN public.next_workspace_reminder(
    NEW.weekday,NEW."timeOfDay",NEW.timezone,NEW."endDate",clock_timestamp() AT TIME ZONE 'UTC') END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER schedule_workspace_reminder BEFORE INSERT OR UPDATE OF text,frequency,weekday,"timeOfDay",timezone,"endDate",paused
ON public."WorkspaceReminder" FOR EACH ROW EXECUTE FUNCTION public.schedule_workspace_reminder();

CREATE FUNCTION public.list_due_reminder_recipients(after_id text,batch_size integer,as_of timestamp)
RETURNS TABLE(id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT owners."userId" FROM (
    SELECT "userId" FROM public."WorkspaceReminder" WHERE "nextAt"<=as_of
    UNION SELECT "userId" FROM public."WorkspaceReminderOccurrence" WHERE "createdAt"<=as_of-interval '30 days'
  ) owners
  WHERE after_id IS NULL OR owners."userId">after_id
  ORDER BY owners."userId" LIMIT least(greatest(batch_size,1),100);
$$;

-- A late tick may recover one recent occurrence, never replay a backlog.
-- Advance the rule and write the occurrence in the same owner transaction.
CREATE FUNCTION public.refresh_personal_reminders(as_of timestamp) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
DECLARE actor text := nullif(current_setting('app.user_id',true),'');
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE='42501';
  END IF;
  DELETE FROM public."WorkspaceReminderOccurrence" WHERE "userId"=actor AND "createdAt"<=as_of-interval '30 days';
  WITH due AS MATERIALIZED (
    SELECT r.id, CASE WHEN r."nextAt"<=as_of-interval '5 minutes' THEN
      public.next_workspace_reminder(r.weekday,r."timeOfDay",r.timezone,r."endDate",as_of-interval '5 minutes')
      ELSE r."nextAt" END AS fire_at
    FROM public."WorkspaceReminder" r
    WHERE r."userId"=actor AND NOT r.paused AND r."nextAt"<=as_of
    ORDER BY r.id FOR UPDATE
  ), advanced AS (
    UPDATE public."WorkspaceReminder" r SET "nextAt"=public.next_workspace_reminder(
      r.weekday,r."timeOfDay",r.timezone,r."endDate",as_of)
    FROM due WHERE r.id=due.id AND r."userId"=actor
    RETURNING r.id,r.version,r.text,due.fire_at
  )
  INSERT INTO public."WorkspaceReminderOccurrence" ("userId","reminderId",version,text,"createdAt")
  SELECT actor,id,version,text,fire_at FROM advanced WHERE fire_at<=as_of
  ON CONFLICT ("reminderId","createdAt") DO NOTHING;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  public.campus_time_utc(date,integer),
  public.campus_reminder_lead(text),
  public.campus_reminder_candidates(timestamp),
  public.refresh_young_reminders(timestamp),
  public.next_workspace_reminder(integer,text,text,date,timestamp),
  public.refresh_personal_reminders(timestamp),
  public.schedule_workspace_reminder(),
  public.list_due_reminder_recipients(text,integer,timestamp)
FROM PUBLIC;
DO $$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON public."NotificationPreference",
      public."WorkspaceReminder",public."WorkspaceReminderOccurrence" TO life_ustc_runtime;
    GRANT USAGE,SELECT ON SEQUENCE public."WorkspaceReminder_id_seq" TO life_ustc_runtime;
    GRANT EXECUTE ON FUNCTION
      public.campus_time_utc(date,integer),
      public.campus_reminder_lead(text),
      public.campus_reminder_candidates(timestamp),
      public.refresh_young_reminders(timestamp),
      public.next_workspace_reminder(integer,text,text,date,timestamp),
      public.refresh_personal_reminders(timestamp)
    TO life_ustc_runtime;
  END IF;
  IF to_regrole('life_ustc_function_owner') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.campus_time_utc(date,integer), public.campus_reminder_lead(text)
      TO life_ustc_function_owner;
    GRANT SELECT ("userId","nextAt") ON public."WorkspaceReminder" TO life_ustc_function_owner;
    GRANT SELECT ("userId","createdAt") ON public."WorkspaceReminderOccurrence" TO life_ustc_function_owner;
    CREATE POLICY "WorkspaceReminder_recipients" ON public."WorkspaceReminder" FOR SELECT TO life_ustc_function_owner USING (true);
    CREATE POLICY "WorkspaceReminderOccurrence_recipients" ON public."WorkspaceReminderOccurrence" FOR SELECT TO life_ustc_function_owner USING (true);
    ALTER FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) FROM life_ustc_function_owner;
  END IF;
  IF to_regrole('life_ustc_maintenance_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.list_due_reminder_recipients(text,integer,timestamp) TO life_ustc_maintenance_runtime;
  END IF;
END;
$$;
COMMIT;
