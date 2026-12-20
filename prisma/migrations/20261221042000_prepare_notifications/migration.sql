BEGIN;

-- A VOLATILE function takes a new READ COMMITTED snapshot for each command.
-- A waiter must see the previous refresh's committed cursors after the lock.
CREATE FUNCTION public.begin_inbox_refresh(as_of timestamp, include_workspace boolean)
RETURNS TABLE (
  "cursor" text, topic text, entity text, revision integer, batch text,
  "recordedAt" timestamp, previous jsonb, "current" jsonb
)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor text := nullif(current_setting('app.user_id', true), '');
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  PERFORM u.id FROM public."User" u WHERE u.id = actor FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF include_workspace THEN
    PERFORM public.refresh_personal_reminders(as_of);
  END IF;

  RETURN QUERY
    SELECT c.id, c.topic, c.entity, n.revision, n.batch, n."recordedAt", n.previous, n.current
    FROM public."NotificationCursor" c
    JOIN public."NotificationChange" n ON n.topic = c.topic AND n.entity = c.entity
      AND n.revision > c.revision
    WHERE c."userId" = actor AND (c.topic = 'young' OR (include_workspace AND c.topic = 'section'))
    ORDER BY c.topic DESC, c.entity, n.revision
    FOR UPDATE OF c;

  -- Countdown reminders and digests depend on favorites and event times,
  -- independently of the change history the caller formats and acknowledges.
  PERFORM public.refresh_young_reminders(as_of);
END
$fn$;

REVOKE ALL ON FUNCTION public.begin_inbox_refresh(timestamp, boolean) FROM PUBLIC;
DO $grants$
BEGIN
  IF to_regrole('life_ustc_runtime') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.begin_inbox_refresh(timestamp, boolean) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
