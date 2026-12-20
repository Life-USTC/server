BEGIN;

-- Each binding sees only the transition relations (and columns) it uses.
-- Keep these statement triggers independent of the current app user. A
-- cascade or a catalog write can withdraw notices for multiple owners.
CREATE FUNCTION public.withdraw_completed_homework_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  -- ON CONFLICT DO NOTHING can leave the transition table empty.
  IF NOT EXISTS (SELECT FROM completions) THEN RETURN NULL; END IF;
  UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
    FROM completions c
    WHERE n."userId" = c."userId" AND n.kind = 'homework_due'
      AND n."sourceId" = c."homeworkId" AND n."expiresAt" > changed_at;
  RETURN NULL;
END
$fn$;

CREATE FUNCTION public.withdraw_changed_todo_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  IF NOT EXISTS (SELECT FROM old_todos) THEN RETURN NULL; END IF;
  -- Match the old recipient and deadline even if the key or owner changed.
  WITH withdrawn AS MATERIALIZED (
    SELECT t."userId", t.id
    FROM old_todos t LEFT JOIN new_todos u ON u.id = t.id AND u."userId" = t."userId"
    WHERE u.id IS NULL OR u.completed OR u."dueAt" IS DISTINCT FROM t."dueAt"
  )
  UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
    FROM withdrawn t
    WHERE n."userId" = t."userId" AND n.kind = 'todo_due'
      AND n."sourceId" = t.id AND n."expiresAt" > changed_at;
  RETURN NULL;
END
$fn$;

CREATE FUNCTION public.withdraw_deleted_todo_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  IF NOT EXISTS (SELECT FROM deleted_todos) THEN RETURN NULL; END IF;
  UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
    FROM deleted_todos t
    WHERE n."userId" = t."userId" AND n.kind = 'todo_due'
      AND n."sourceId" = t.id AND n."expiresAt" > changed_at;
  RETURN NULL;
END
$fn$;

CREATE FUNCTION public.withdraw_section_reminders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  IF NOT EXISTS (SELECT FROM memberships) THEN RETURN NULL; END IF;
  -- Deletion withdraws all deadlines before the deferred trigger removes
  -- the cursor. A teaching assistant still needs class and exam reminders.
  UPDATE public."CampusNotification" n SET "expiresAt" = changed_at
    FROM memberships s JOIN public."NotificationCursor" c
      ON c."userId" = s."userId" AND c.topic = 'section' AND c.entity = s."sectionId"::text
    WHERE n."userId" = s."userId" AND n."cursorId" = c.id AND n."expiresAt" > changed_at
      AND (TG_OP = 'DELETE' OR (s.kind = 'teaching_assistant' AND n.kind = 'homework_due'));
  RETURN NULL;
END
$fn$;

REVOKE EXECUTE ON FUNCTION
  public.withdraw_completed_homework_reminders(),
  public.withdraw_changed_todo_reminders(),
  public.withdraw_deleted_todo_reminders(),
  public.withdraw_section_reminders()
FROM PUBLIC;

CREATE OR REPLACE TRIGGER withdraw_workspace_reminder AFTER INSERT ON public."HomeworkCompletion"
  REFERENCING NEW TABLE AS completions
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_completed_homework_reminders();

CREATE OR REPLACE TRIGGER withdraw_workspace_reminder AFTER UPDATE ON public."Todo"
  REFERENCING OLD TABLE AS old_todos NEW TABLE AS new_todos
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_changed_todo_reminders();
CREATE OR REPLACE TRIGGER withdraw_deleted_workspace_reminder AFTER DELETE ON public."Todo"
  REFERENCING OLD TABLE AS deleted_todos
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_deleted_todo_reminders();

CREATE OR REPLACE TRIGGER withdraw_workspace_reminder AFTER UPDATE ON public."UserSectionSubscription"
  REFERENCING NEW TABLE AS memberships
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_section_reminders();
CREATE OR REPLACE TRIGGER withdraw_deleted_workspace_reminder AFTER DELETE ON public."UserSectionSubscription"
  REFERENCING OLD TABLE AS memberships
  FOR EACH STATEMENT EXECUTE FUNCTION public.withdraw_section_reminders();

DROP FUNCTION public.withdraw_workspace_reminder();

COMMIT;
