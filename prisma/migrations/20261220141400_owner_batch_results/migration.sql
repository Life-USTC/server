BEGIN;

-- RETURNING has no ordering guarantee. Report the changed subset in the
-- same first-occurrence order as accepted_ids, even for a bulk DELETE.
-- Keep the lifecycle lock order independent of the request order.
CREATE OR REPLACE FUNCTION public.change_section_subscriptions(p_ids integer[], p_add boolean)
RETURNS TABLE (accepted_ids integer[], changed_ids integer[])
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  section_id integer;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR p_add IS NULL THEN
    RAISE EXCEPTION 'Missing membership change' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public."User" WHERE id = actor FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  accepted_ids := ARRAY(
    SELECT id FROM unnest(p_ids) WITH ORDINALITY AS candidates(id, n)
    WHERE id IS NOT NULL GROUP BY id ORDER BY min(n)
  );
  -- Match static-import-bridge's exclusive locks in ascending section order.
  -- Read retirement in a separate statement AFTER all waits have finished.
  FOR section_id IN SELECT id FROM unnest(accepted_ids) AS sections(id) ORDER BY id LOOP
    PERFORM pg_advisory_xact_lock_shared(hashtext('life-ustc-section-lifecycle'), section_id);
  END LOOP;

  IF p_add THEN
    accepted_ids := ARRAY(
      SELECT s.id FROM unnest(accepted_ids) WITH ORDINALITY AS candidates(id, n)
      JOIN public."Section" AS s ON s.id = candidates.id
      WHERE s."retiredAt" IS NULL ORDER BY candidates.n
    );
    WITH added AS (
      INSERT INTO public."UserSectionSubscription" ("userId", "sectionId")
      SELECT actor, id FROM unnest(accepted_ids) AS sections(id)
      ON CONFLICT ("userId", "sectionId") DO NOTHING
      RETURNING "sectionId"
    )
    SELECT coalesce(array_agg(input.id ORDER BY input.n), '{}'::integer[]) INTO changed_ids
    FROM unnest(accepted_ids) WITH ORDINALITY AS input(id, n)
    JOIN added ON added."sectionId" = input.id;
  ELSE
    -- Retired sections remain removable and existing roles are never overwritten.
    WITH removed AS (
      DELETE FROM public."UserSectionSubscription"
      WHERE "userId" = actor AND "sectionId" = ANY(accepted_ids)
      RETURNING "sectionId"
    )
    SELECT coalesce(array_agg(input.id ORDER BY input.n), '{}'::integer[]) INTO changed_ids
    FROM unnest(accepted_ids) WITH ORDINALITY AS input(id, n)
    JOIN removed ON removed."sectionId" = input.id;
  END IF;
  RETURN NEXT;
END
$function$;

-- count(*) is bigint. Compare it without a narrowing assignment when
-- validating that every supplied subscription was advanced exactly once.
CREATE OR REPLACE FUNCTION public.record_young_notification_changes(p_changes jsonb)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  updated bigint;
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

COMMIT;
