BEGIN;

-- Keep the existing trigger's owner, restricted search path and permissions.
-- A transition relation contains rows from this statement only, including
-- writes made by the previous Worker and cascades without an app user context.
CREATE OR REPLACE FUNCTION public.withdraw_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  -- Statement triggers also run for missing targets and ON CONFLICT skips.
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT FROM old_rows) THEN RETURN NULL; END IF;
  ELSIF NOT EXISTS (SELECT FROM new_rows) THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'HomeworkCompletion' THEN
    UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
      FROM new_rows c
      WHERE n."userId" = c."userId" AND n.kind = 'homework_due'
        AND n."sourceId" = c."homeworkId" AND n."expiresAt" > changed_at;
  ELSIF TG_TABLE_NAME = 'Todo' THEN
    IF TG_OP = 'DELETE' THEN
      UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
        FROM old_rows t
        WHERE n."userId" = t."userId" AND n.kind = 'todo_due'
          AND n."sourceId" = t.id AND n."expiresAt" > changed_at;
    ELSE
      WITH withdrawn AS MATERIALIZED (
        SELECT t."userId", t.id
        FROM old_rows t LEFT JOIN new_rows u ON u.id = t.id AND u."userId" = t."userId"
        WHERE u.id IS NULL OR u.completed OR u."dueAt" IS DISTINCT FROM t."dueAt"
      )
      UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
        FROM withdrawn t
        WHERE n."userId" = t."userId" AND n.kind = 'todo_due'
          AND n."sourceId" = t.id AND n."expiresAt" > changed_at;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    -- The deferred favorite trigger removes these cursors at commit.
    UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
      FROM old_rows s JOIN public."NotificationCursor" c
        ON c."userId" = s."userId" AND c.topic = 'section' AND c.entity = s."sectionId"::text
      WHERE n."userId" = s."userId" AND n."cursorId" = c.id AND n."expiresAt" > changed_at;
  ELSE
    UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
      FROM new_rows s JOIN public."NotificationCursor" c
        ON c."userId" = s."userId" AND c.topic = 'section' AND c.entity = s."sectionId"::text
      WHERE s.kind = 'teaching_assistant' AND n.kind = 'homework_due'
        AND n."userId" = s."userId" AND n."cursorId" = c.id AND n."expiresAt" > changed_at;
  END IF;
  RETURN NULL;
END
$fn$;

-- PostgreSQL exposes transition tables for one event at a time. Compare the
-- old and new deadlines above because UPDATE OF cannot use transition tables.
DROP TRIGGER withdraw_workspace_reminder ON public."Todo";
CREATE TRIGGER withdraw_workspace_reminder AFTER UPDATE ON public."Todo"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_workspace_reminder();
CREATE TRIGGER withdraw_deleted_workspace_reminder AFTER DELETE ON public."Todo"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_workspace_reminder();

DROP TRIGGER withdraw_workspace_reminder ON public."HomeworkCompletion";
CREATE TRIGGER withdraw_workspace_reminder AFTER INSERT ON public."HomeworkCompletion"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_workspace_reminder();

DROP TRIGGER withdraw_workspace_reminder ON public."UserSectionSubscription";
CREATE TRIGGER withdraw_workspace_reminder AFTER UPDATE ON public."UserSectionSubscription"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_workspace_reminder();
CREATE TRIGGER withdraw_deleted_workspace_reminder AFTER DELETE ON public."UserSectionSubscription"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_workspace_reminder();

COMMIT;
