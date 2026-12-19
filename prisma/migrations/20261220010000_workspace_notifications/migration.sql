BEGIN;

-- A projection is shared by all followers of one public object. No personal
-- data, source payloads or delivery work cross the catalogue writer boundary.
CREATE TABLE public."NotificationWatch" (
  topic text NOT NULL,
  entity text NOT NULL,
  followers integer NOT NULL CHECK (followers > 0),
  revision integer NOT NULL DEFAULT 0,
  pending boolean NOT NULL DEFAULT false,
  state jsonb NOT NULL,
  PRIMARY KEY (topic, entity)
);
CREATE TABLE public."NotificationChange" (
  topic text NOT NULL,
  entity text NOT NULL,
  revision integer NOT NULL,
  batch text NOT NULL DEFAULT pg_current_xact_id()::text,
  "recordedAt" timestamp(3) NOT NULL DEFAULT (clock_timestamp() AT TIME ZONE 'UTC'),
  previous jsonb NOT NULL,
  current jsonb NOT NULL,
  PRIMARY KEY (topic, entity, revision),
  FOREIGN KEY (topic, entity) REFERENCES public."NotificationWatch"(topic, entity)
    ON UPDATE CASCADE ON DELETE CASCADE
);

-- One cursor per continuous favorite. Deleting and re-adding a favorite gets
-- a fresh identity even if the subscription table has a composite key.
CREATE TABLE public."NotificationCursor" (
  id text NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
  "userId" text NOT NULL,
  topic text NOT NULL,
  entity text NOT NULL,
  revision integer NOT NULL,
  PRIMARY KEY ("userId", topic, entity)
);
CREATE INDEX "NotificationCursor_topic_entity_revision_idx"
  ON public."NotificationCursor"(topic, entity, revision);

CREATE TABLE public."CampusNotification" (
  id text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  "bodyEn" text NOT NULL,
  href text NOT NULL,
  "dedupeKey" text NOT NULL,
  "sourceId" text NOT NULL,
  "cursorId" text,
  "coveredAt" timestamp(3),
  "startsAt" timestamp(3),
  "endsAt" timestamp(3),
  location text,
  "roomCode" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" timestamp(3),
  "expiresAt" timestamp(3),
  UNIQUE ("userId", "dedupeKey")
);
CREATE INDEX "CampusNotification_userId_createdAt_id_idx"
  ON public."CampusNotification"("userId", "createdAt", id);
REVOKE ALL ON TABLE public."NotificationWatch", public."NotificationChange",
  public."NotificationCursor", public."CampusNotification" FROM PUBLIC;

ALTER TABLE public."CampusNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CampusNotification" FORCE ROW LEVEL SECURITY;
CREATE POLICY "CampusNotification_owner_isolation" ON public."CampusNotification" FOR ALL
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("userId" = NULLIF(current_setting('app.user_id', true), ''));

-- Only the trigger owner maintains watches and membership. The app may read
-- the caller's pending changes and advance the caller's cursors, nothing else.
ALTER TABLE public."NotificationCursor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NotificationCursor" FORCE ROW LEVEL SECURITY;
CREATE POLICY "NotificationCursor_owner_isolation" ON public."NotificationCursor" FOR ALL
  USING ("userId" = NULLIF(current_setting('app.user_id', true), ''))
  WITH CHECK ("userId" = NULLIF(current_setting('app.user_id', true), ''));
CREATE POLICY "NotificationCursor_projector" ON public."NotificationCursor"
  FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true);
ALTER TABLE public."NotificationChange" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."NotificationChange" FORCE ROW LEVEL SECURITY;
CREATE POLICY "NotificationChange_projector" ON public."NotificationChange"
  FOR ALL TO CURRENT_USER USING (true) WITH CHECK (true);
CREATE POLICY "NotificationChange_pending" ON public."NotificationChange" FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public."NotificationCursor" c
    WHERE c."userId" = NULLIF(current_setting('app.user_id', true), '')
      AND (c.topic, c.entity) = ("NotificationChange".topic, "NotificationChange".entity)
      AND c.revision < "NotificationChange".revision
  ));

-- The projection deliberately ignores import row IDs, enrollment counts,
-- room capacities and ordering. Public exam IDs are text even in JSON.
CREATE FUNCTION public.notification_projection(topic text, entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
BEGIN
  IF topic = 'young' THEN
    RETURN (SELECT jsonb_build_object(
      'name', e.name, 'location', e.location, 'status', e.status,
      'signupStatusCode', e."signupStatusCode", 'sourceMissing', e."sourceMissing",
      'startAt', e."startAt", 'endAt', e."endAt", 'applyStartAt', e."applyStartAt",
      'applyEndAt', e."applyEndAt", 'requiresSignup', e."requiresSignup",
      'isOnline', e."isOnline", 'scope', e."signupScopeCode", 'grades', e.grades,
      'departments', ARRAY(SELECT DISTINCT unnest(e."signupDepartmentIds") ORDER BY 1),
      'organizations', ARRAY(
        SELECT jsonb_build_array(m.role, m."organizationSourceId")
        FROM public."YoungEventOrganizationMember" m WHERE m."eventId" = e.id
        UNION SELECT jsonb_build_array('organizing_unit', e."departmentId")
          WHERE e."departmentId" IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM public."YoungEventOrganizationMember" m
            WHERE m."eventId" = e.id AND m.role = 'organizing_unit')
        ORDER BY 1))
      FROM public."YoungEvent" e WHERE e."youngId" = entity);
  END IF;
  RETURN (SELECT jsonb_build_object(
    'retired', c."retiredAt" IS NOT NULL,
    'teachers', ARRAY(
      SELECT DISTINCT trim(t."nameCn") FROM public."_SectionTeachers" a
      JOIN public."Teacher" t ON t.id = a."B"
      WHERE a."A" = c.id AND trim(t."nameCn") <> '' ORDER BY 1),
    'slots', ARRAY(
      SELECT DISTINCT jsonb_build_object(
        'group', g.no, 'date', s.date, 'week', s."weekIndex", 'day', s.weekday,
        'start', s."startTime", 'end', s."endTime", 'first', s."startUnit", 'last', s."endUnit",
        'place', CASE WHEN nullif(btrim(s."customPlace"), '') IS NOT NULL
                      THEN to_jsonb(btrim(s."customPlace"))
                      WHEN r.id IS NOT NULL THEN jsonb_build_array(p."nameCn", b."nameCn", r.code, r."nameCn")
                 END)
      FROM public."Schedule" s JOIN public."ScheduleGroup" g ON g.id = s."scheduleGroupId"
      LEFT JOIN public."Room" r ON r.id = s."roomId"
      LEFT JOIN public."Building" b ON b.id = r."buildingId"
      LEFT JOIN public."Campus" p ON p.id = b."campusId"
      WHERE s."sectionId" = c.id ORDER BY 1),
    'exams', ARRAY(
      SELECT jsonb_build_object(
        'id', e."jwId"::text, 'date', e."examDate", 'start', e."startTime", 'end', e."endTime",
        'mode', e."examMode", 'type', e."examType", 'batch', b."nameCn",
        'rooms', ARRAY(SELECT DISTINCT btrim(x.room) FROM public."ExamRoom" x
                       WHERE x."examId" = e.id AND btrim(x.room) <> '' ORDER BY 1))
      FROM public."Exam" e LEFT JOIN public."ExamBatch" b ON b.id = e."examBatchId"
      WHERE e."sectionId" = c.id ORDER BY e."jwId"),
    'homeworks', ARRAY(
      SELECT jsonb_build_object('id', h.id, 'title', h.title, 'due', h."submissionDueAt")
      FROM public."Homework" h WHERE h."sectionId" = c.id AND h."deletedAt" IS NULL ORDER BY h.id)
    ) FROM public."Section" c WHERE c.id = entity::integer);
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.notification_projection(text, text) FROM PUBLIC;

-- Build one silent baseline per already followed object. These two migration
-- policies are dropped in this transaction before anyone else can use them.
CREATE POLICY notification_seed ON public."UserSectionSubscription" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY notification_seed ON public."UserYoungEventSubscription" FOR SELECT TO CURRENT_USER USING (true);
INSERT INTO public."NotificationCursor" ("userId", topic, entity, revision)
  SELECT "userId", 'section', "sectionId"::text, 0 FROM public."UserSectionSubscription"
  UNION ALL SELECT "userId", 'young', "youngId", -1 FROM public."UserYoungEventSubscription";
DROP POLICY notification_seed ON public."UserSectionSubscription";
DROP POLICY notification_seed ON public."UserYoungEventSubscription";
INSERT INTO public."NotificationWatch" (topic, entity, followers, state)
  SELECT topic, entity, count(*), public.notification_projection(topic, entity)
  FROM public."NotificationCursor" GROUP BY topic, entity;

-- Only pre-migration activity favorites need the legacy observedState check.
-- Revision zero is their shared checkpoint. A new favorite starts at zero or
-- later and cannot replay a change that committed while it was being saved.
INSERT INTO public."NotificationChange" (topic, entity, revision, previous, current)
  SELECT topic, entity, 0, state, state FROM public."NotificationWatch" WHERE topic = 'young';

-- Register at commit. An uncommitted favorite neither blocks an import nor
-- sees changes committed before the favorite. A conflicting ON CONFLICT
-- insert does not increment the follower count.
CREATE FUNCTION public.notification_follow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  category text := TG_ARGV[0];
  subject text;
  version integer;
  remaining integer;
  baseline jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."userId" = OLD."userId"
     AND (to_jsonb(OLD) ->> TG_ARGV[1]) = (to_jsonb(NEW) ->> TG_ARGV[1]) THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    subject := to_jsonb(OLD) ->> TG_ARGV[1];
    DELETE FROM public."NotificationCursor"
      WHERE "userId" = OLD."userId" AND topic = category AND entity = subject;
    IF FOUND THEN
      SELECT followers INTO remaining FROM public."NotificationWatch"
        WHERE topic = category AND entity = subject FOR UPDATE;
      IF remaining = 1 THEN
        DELETE FROM public."NotificationWatch" WHERE topic = category AND entity = subject;
      ELSE
        UPDATE public."NotificationWatch" SET followers = followers - 1
          WHERE topic = category AND entity = subject;
      END IF;
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    subject := to_jsonb(NEW) ->> TG_ARGV[1];
    UPDATE public."NotificationWatch" SET followers = followers + 1
      WHERE topic = category AND entity = subject
      RETURNING revision + CASE WHEN pending THEN
        (state IS DISTINCT FROM public.notification_projection(category, subject))::int
        ELSE 0 END INTO version;
    IF NOT FOUND THEN
      baseline := public.notification_projection(category, subject);
      -- The new subscription and its section may already have been removed
      -- by a cascade in this same transaction.
      IF baseline IS NULL THEN RETURN NULL; END IF;
      INSERT INTO public."NotificationWatch" AS w (topic, entity, followers, state)
        VALUES (category, subject, 1, baseline)
        ON CONFLICT (topic, entity) DO UPDATE SET followers = w.followers + 1
        RETURNING revision INTO version;
    END IF;
    INSERT INTO public."NotificationCursor" ("userId", topic, entity, revision)
      VALUES (NEW."userId", category, subject, version);
  END IF;
  RETURN NULL;
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.notification_follow() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER notification_favorite
  AFTER INSERT OR UPDATE OF "userId", "sectionId" OR DELETE ON public."UserSectionSubscription"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.notification_follow('section', 'sectionId');
CREATE CONSTRAINT TRIGGER notification_favorite
  AFTER INSERT OR UPDATE OF "userId", "youngId" OR DELETE ON public."UserYoungEventSubscription"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION public.notification_follow('young', 'youngId');

-- Transition tables preserve both sides of moves. Only the first touch of
-- a watched key queues a deferred comparison. The trigger never sends mail,
-- invokes a network service or reads a user's subscription or inbox.
CREATE FUNCTION public.notification_collect() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  source_rows text := CASE TG_OP WHEN 'INSERT' THEN 'SELECT * FROM new_rows'
                                 WHEN 'DELETE' THEN 'SELECT * FROM old_rows'
                                 ELSE 'SELECT * FROM old_rows UNION ALL SELECT * FROM new_rows' END;
  targets text;
BEGIN
  targets := CASE TG_TABLE_NAME
    WHEN 'Section' THEN 'SELECT id::text FROM changed'
    WHEN '_SectionTeachers' THEN 'SELECT "A"::text FROM changed'
    WHEN 'Teacher' THEN 'SELECT a."A"::text FROM changed c
                       JOIN public."_SectionTeachers" a ON a."B" = c.id'
    WHEN 'Schedule' THEN 'SELECT "sectionId"::text FROM changed'
    WHEN 'ScheduleGroup' THEN 'SELECT "sectionId"::text FROM changed'
    WHEN 'Room' THEN 'SELECT s."sectionId"::text FROM changed c
                       JOIN public."Schedule" s ON s."roomId" = c.id'
    WHEN 'Building' THEN 'SELECT s."sectionId"::text FROM changed c
                       JOIN public."Room" r ON r."buildingId" = c.id
                       JOIN public."Schedule" s ON s."roomId" = r.id'
    WHEN 'Campus' THEN 'SELECT s."sectionId"::text FROM changed c
                       JOIN public."Building" b ON b."campusId" = c.id
                       JOIN public."Room" r ON r."buildingId" = b.id
                       JOIN public."Schedule" s ON s."roomId" = r.id'
    WHEN 'Exam' THEN 'SELECT "sectionId"::text FROM changed'
    WHEN 'ExamRoom' THEN 'SELECT e."sectionId"::text FROM changed c
                       JOIN public."Exam" e ON e.id = c."examId"'
    WHEN 'ExamBatch' THEN 'SELECT e."sectionId"::text FROM changed c
                       JOIN public."Exam" e ON e."examBatchId" = c.id'
    WHEN 'Homework' THEN 'SELECT "sectionId"::text FROM changed'
    WHEN 'YoungEvent' THEN 'SELECT "youngId" FROM changed'
    WHEN 'YoungEventOrganizationMember' THEN 'SELECT e."youngId" FROM changed c
                       JOIN public."YoungEvent" e ON e.id = c."eventId"'
  END;
  EXECUTE format('WITH changed AS (%s), keys(entity) AS (%s),
    touched AS (
      SELECT w.entity FROM public."NotificationWatch" w
      WHERE w.topic = $1 AND NOT w.pending AND w.entity IN (SELECT entity FROM keys)
      ORDER BY w.entity FOR UPDATE
    )
    UPDATE public."NotificationWatch" w SET pending = true
    FROM touched t WHERE w.topic = $1 AND w.entity = t.entity', source_rows, targets)
    USING TG_ARGV[0];
  RETURN NULL;
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.notification_collect() FROM PUBLIC;

CREATE FUNCTION public.notification_compare() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  next_state jsonb;
BEGIN
  next_state := public.notification_projection(NEW.topic, NEW.entity);
  -- A deleted section cascades to its subscriptions. An unavailable source
  -- without a replacement record is not evidence of a cancellation.
  IF next_state IS NOT NULL AND next_state IS DISTINCT FROM NEW.state THEN
    UPDATE public."NotificationWatch"
      SET state = next_state, revision = revision + 1, pending = false
      WHERE topic = NEW.topic AND entity = NEW.entity AND pending;
    IF FOUND THEN
      INSERT INTO public."NotificationChange" (topic, entity, revision, previous, current)
        VALUES (NEW.topic, NEW.entity, NEW.revision + 1, NEW.state, next_state);
    END IF;
  ELSE
    UPDATE public."NotificationWatch" SET pending = false
      WHERE topic = NEW.topic AND entity = NEW.entity AND pending;
  END IF;
  RETURN NULL;
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.notification_compare() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER notification_compare
  AFTER UPDATE ON public."NotificationWatch" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.pending AND NOT OLD.pending)
  EXECUTE FUNCTION public.notification_compare();

DO $install$
DECLARE
  relation text;
  operation text;
  transitions text;
  category text;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'Section', '_SectionTeachers', 'Teacher', 'Schedule', 'ScheduleGroup', 'Room', 'Building', 'Campus',
    'Exam', 'ExamRoom', 'ExamBatch', 'Homework', 'YoungEvent', 'YoungEventOrganizationMember'
  ] LOOP
    category := CASE WHEN relation LIKE 'Young%' THEN 'young' ELSE 'section' END;
    FOREACH operation IN ARRAY ARRAY['INSERT', 'UPDATE', 'DELETE'] LOOP
      transitions := CASE operation WHEN 'INSERT' THEN 'NEW TABLE AS new_rows'
                                    WHEN 'DELETE' THEN 'OLD TABLE AS old_rows'
                                    ELSE 'OLD TABLE AS old_rows NEW TABLE AS new_rows' END;
      EXECUTE format('CREATE TRIGGER %I AFTER %s ON public.%I REFERENCING %s
                      FOR EACH STATEMENT EXECUTE FUNCTION public.notification_collect(%L)',
                      'notification_' || lower(operation), operation, relation, transitions, category);
    END LOOP;
  END LOOP;
END
$install$;

-- One sweep instead of one DELETE per subscriber. Two owners finishing at
-- once cannot strand a revision by each observing the other's old cursor.
CREATE FUNCTION public.prune_workspace_notification_changes() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
  WITH delivered AS (
    SELECT n.topic, n.entity, n.revision FROM public."NotificationChange" n
    WHERE NOT EXISTS (
      SELECT 1 FROM public."NotificationCursor" c
      WHERE c.topic = n.topic AND c.entity = n.entity AND c.revision < n.revision
    )
    ORDER BY n.topic, n.entity, n.revision LIMIT 1000
  ), removed AS (
    DELETE FROM public."NotificationChange" n USING delivered d
    WHERE (n.topic, n.entity, n.revision) = (d.topic, d.entity, d.revision)
    RETURNING 1
  )
  SELECT count(*) FROM removed
$fn$;
REVOKE EXECUTE ON FUNCTION public.prune_workspace_notification_changes() FROM PUBLIC;

-- Completion and unfollowing can remove an owner from the next cron page.
-- Expire their existing countdown in the same write, keeping its read time.
-- Restrict every update to the owner on the source record, also on FK cascades.
CREATE FUNCTION public.withdraw_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF TG_TABLE_NAME = 'Todo' THEN
    IF TG_OP = 'DELETE' OR NEW.completed OR NEW."dueAt" IS DISTINCT FROM OLD."dueAt" THEN
      UPDATE public."CampusNotification" SET "expiresAt" = changed_at
        WHERE "userId" = OLD."userId" AND kind = 'todo_due'
          AND "sourceId" = OLD.id AND "expiresAt" > changed_at;
    END IF;
  ELSIF TG_TABLE_NAME = 'HomeworkCompletion' THEN
    UPDATE public."CampusNotification" SET "expiresAt" = changed_at
      WHERE "userId" = NEW."userId" AND kind = 'homework_due'
        AND "sourceId" = NEW."homeworkId" AND "expiresAt" > changed_at;
  ELSIF TG_OP = 'DELETE' OR NEW.kind::text = 'teaching_assistant' THEN
    UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
      FROM public."NotificationCursor" c
      WHERE c."userId" = OLD."userId" AND c.topic = 'section' AND c.entity = OLD."sectionId"::text
        AND n."userId" = OLD."userId" AND n."cursorId" = c.id
        AND (TG_OP = 'DELETE' OR n.kind = 'homework_due') AND n."expiresAt" > changed_at;
  END IF;
  RETURN NULL;
END
$fn$;
REVOKE EXECUTE ON FUNCTION public.withdraw_workspace_reminder() FROM PUBLIC;
CREATE TRIGGER withdraw_workspace_reminder AFTER DELETE OR UPDATE OF completed, "dueAt" ON public."Todo"
  FOR EACH ROW EXECUTE FUNCTION public.withdraw_workspace_reminder();
CREATE TRIGGER withdraw_workspace_reminder AFTER INSERT ON public."HomeworkCompletion"
  FOR EACH ROW EXECUTE FUNCTION public.withdraw_workspace_reminder();
CREATE TRIGGER withdraw_workspace_reminder AFTER DELETE OR UPDATE OF kind ON public."UserSectionSubscription"
  FOR EACH ROW EXECUTE FUNCTION public.withdraw_workspace_reminder();

-- Date+HHMM belongs to Asia/Shanghai. Bound the indexed source dates
-- before comparing instants, and keep all pages on the same sweep clock.
CREATE FUNCTION public.list_workspace_notification_recipients(
  after_id text, batch_size integer, as_of timestamp
) RETURNS TABLE (id text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  WITH clock AS (
    SELECT (as_of AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Shanghai' AS local_time
  ), due_sections AS (
    SELECT s."sectionId" FROM public."Schedule" s CROSS JOIN clock
      WHERE s.date BETWEEN local_time::date AND (local_time + interval '30 minutes')::date
        AND s."startTime" BETWEEN 0 AND 2359 AND s."startTime" % 100 < 60
        AND s.date + make_interval(mins => (s."startTime" / 100) * 60 + s."startTime" % 100)
          BETWEEN local_time AND local_time + interval '30 minutes'
    UNION SELECT e."sectionId" FROM public."Exam" e CROSS JOIN clock
      WHERE e."examDate" BETWEEN local_time::date AND (local_time + interval '24 hours')::date
        AND e."startTime" BETWEEN 0 AND 2359 AND e."startTime" % 100 < 60
        AND e."examDate" + make_interval(mins => (e."startTime" / 100) * 60 + e."startTime" % 100)
          BETWEEN local_time AND local_time + interval '24 hours'
    UNION SELECT h."sectionId" FROM public."Homework" h
      WHERE h."deletedAt" IS NULL AND h."submissionDueAt" BETWEEN as_of AND as_of + interval '24 hours'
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
      WHERE NOT completed AND "dueAt" BETWEEN as_of AND as_of + interval '24 hours'
  ) recipients WHERE after_id IS NULL OR recipients."userId" > after_id
  ORDER BY recipients."userId" LIMIT LEAST(GREATEST(batch_size, 1), 100);
$fn$;
REVOKE EXECUTE ON FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."CampusNotification" TO life_ustc_runtime;
    GRANT SELECT ON public."NotificationChange", public."NotificationCursor" TO life_ustc_runtime;
    GRANT UPDATE (revision) ON public."NotificationCursor" TO life_ustc_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_function_owner') THEN
    GRANT SELECT (topic, entity, revision), DELETE ON public."NotificationChange" TO life_ustc_function_owner;
    CREATE POLICY "NotificationChange_delivered" ON public."NotificationChange" FOR SELECT TO life_ustc_function_owner USING (true);
    CREATE POLICY "NotificationChange_prune" ON public."NotificationChange" FOR DELETE TO life_ustc_function_owner USING (true);
    ALTER FUNCTION public.prune_workspace_notification_changes() OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.prune_workspace_notification_changes() FROM life_ustc_function_owner;
    GRANT SELECT ("sectionId", date, "startTime") ON public."Schedule" TO life_ustc_function_owner;
    GRANT SELECT ("sectionId", "examDate", "startTime") ON public."Exam" TO life_ustc_function_owner;
    GRANT SELECT (topic, entity, revision) ON public."NotificationWatch" TO life_ustc_function_owner;
    GRANT SELECT ("userId", topic, entity, revision) ON public."NotificationCursor" TO life_ustc_function_owner;
    CREATE POLICY "NotificationCursor_recipients" ON public."NotificationCursor" FOR SELECT TO life_ustc_function_owner USING (true);
    GRANT SELECT ("userId", completed, "dueAt") ON public."Todo" TO life_ustc_function_owner;
    CREATE POLICY "Todo_notification_recipients" ON public."Todo"
      FOR SELECT TO life_ustc_function_owner USING (true);
    ALTER FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) OWNER TO life_ustc_function_owner;
    REVOKE EXECUTE ON FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) FROM life_ustc_function_owner;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_maintenance_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.prune_workspace_notification_changes() TO life_ustc_maintenance_runtime;
    GRANT EXECUTE ON FUNCTION public.list_workspace_notification_recipients(text, integer, timestamp) TO life_ustc_maintenance_runtime;
  END IF;
END
$grants$;

COMMIT;
