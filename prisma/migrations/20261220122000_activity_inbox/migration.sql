BEGIN;

-- One visibility rule for activity pages, the bell and the combined feed.
-- Those callers add their own channel, permission and delivery restrictions.
CREATE FUNCTION public.visible_young_notifications(p_at timestamp, p_unread boolean)
RETURNS TABLE (
  id text, "youngId" text, "organizerId" text, kind text, title text, body text,
  "createdAt" timestamp, "readAt" timestamp, "expiresAt" timestamp
)
LANGUAGE sql STABLE SECURITY INVOKER
BEGIN ATOMIC
  SELECT n.id, n."youngId", n."organizerId", n.kind, n.title, n.body,
         n."createdAt", n."readAt", n."expiresAt"
  FROM public."YoungNotification" n
  WHERE n."userId" = NULLIF(current_setting('app.user_id', true), '')
    AND (n."expiresAt" IS NULL OR n."expiresAt" > p_at)
    AND (NOT p_unread OR n."readAt" IS NULL);
END;

-- One owner can observe several committed updates to an event between polls.
-- Allocate subscription revisions and insert their notices together. Keep the
-- existing subscription-scoped deduplication key even after an unfollow.
CREATE FUNCTION public.record_young_notification_changes(p_changes jsonb)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  updated integer;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected activity changes' USING ERRCODE = '22023';
  END IF;

  WITH advanced AS (
    UPDATE public."UserYoungEventSubscription" s
    SET "observedState" = c.state,
        "observedRevision" = s."observedRevision" + jsonb_array_length(c.history)
    FROM jsonb_to_recordset(p_changes) AS c("youngId" text, state text, history jsonb)
    WHERE s."userId" = actor AND s."youngId" = c."youngId" AND jsonb_array_length(c.history) > 0
    RETURNING s.id, s."youngId", s."observedRevision" - jsonb_array_length(c.history) AS base, c.history
  ), inserted AS (
    INSERT INTO public."YoungNotification" (id, "userId", "youngId", kind, title, body, "dedupeKey", "createdAt")
    SELECT gen_random_uuid()::text, actor, s."youngId", 'event_changed', e.item->>'name', e.item->>'body',
      s.id || ':change:' || (s.base + e.ord), (e.item->>'at')::timestamp
    FROM advanced s CROSS JOIN LATERAL jsonb_array_elements(s.history) WITH ORDINALITY e(item, ord)
  )
  SELECT count(*) INTO updated FROM advanced;
  IF updated <> jsonb_array_length(p_changes) THEN
    RAISE EXCEPTION 'Missing or duplicate activity subscription during notification refresh';
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION public.visible_young_notifications(timestamp, boolean),
  public.record_young_notification_changes(jsonb) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.visible_young_notifications(timestamp, boolean),
      public.record_young_notification_changes(jsonb) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
