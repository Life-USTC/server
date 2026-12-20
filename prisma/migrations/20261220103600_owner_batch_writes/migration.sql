BEGIN;

-- One request can change up to 100 tasks. Never infer deletion from a missing
-- completion flag. Only return rows the caller actually changed.
CREATE FUNCTION public.change_todos(
  p_action text, p_ids text[], p_completed boolean[] DEFAULT NULL
) RETURNS SETOF public."Todo"
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  targets text[];
  changed_at timestamp;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 100 OR array_ndims(p_ids) <> 1
     OR (SELECT count(DISTINCT id) FROM unnest(p_ids) ids(id)
         WHERE id = btrim(id) AND id <> '') <> cardinality(p_ids)
     OR NOT (CASE p_action
       WHEN 'delete' THEN p_completed IS NULL
       WHEN 'complete' THEN p_completed IS NOT NULL AND array_ndims(p_completed) = 1
         AND cardinality(p_completed) = cardinality(p_ids)
         AND NOT EXISTS (SELECT FROM unnest(p_completed) flags(flag) WHERE flag IS NULL)
       ELSE false
     END)
  THEN
    RAISE EXCEPTION 'Invalid task batch' USING ERRCODE = '22023';
  END IF;

  -- Inbox refresh locks the owner before touching notices and deadlines.
  -- Take a compatible reader lock first, then lock overlapping tasks by ID.
  PERFORM id FROM public."User" WHERE id = actor FOR KEY SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  targets := ARRAY(
    SELECT id FROM public."Todo"
    WHERE "userId" = actor AND id = ANY(p_ids) ORDER BY id FOR UPDATE
  );
  IF cardinality(targets) = 0 THEN RETURN; END IF;

  IF p_action = 'delete' THEN
    RETURN QUERY DELETE FROM public."Todo"
      WHERE "userId" = actor AND id = ANY(targets) RETURNING *;
  ELSE
    changed_at := clock_timestamp() AT TIME ZONE 'UTC';
    RETURN QUERY UPDATE public."Todo" t
      SET completed = requested.flag,
          "updatedAt" = changed_at
      FROM unnest(p_ids, p_completed) AS requested(id, flag)
      WHERE t."userId" = actor AND t.id = requested.id AND requested.id = ANY(targets)
      RETURNING t.*;
  END IF;
END
$fn$;

-- Use the same owner, suspension and moderation rules for one or many deletes.
-- The caller appends audit rows for the successful IDs before committing.
CREATE FUNCTION public.delete_own_comments(p_ids text[])
RETURNS TABLE (position_no integer, comment_id text, error_code text, suspension_reason text)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  denied text;
  reason text;
  targets text[];
  removed text[];
  changed_at timestamp;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 50 OR array_ndims(p_ids) <> 1
     OR (SELECT count(DISTINCT id) FROM unnest(p_ids) ids(id)
         WHERE id = btrim(id) AND id <> '') <> cardinality(p_ids)
  THEN
    RAISE EXCEPTION 'Invalid comment batch' USING ERRCODE = '22023';
  END IF;

  -- Suspension changes take FOR NO KEY UPDATE. Check in a fresh statement
  -- after waiting for that writer. Other requests by the same actor can share.
  PERFORM id FROM public."User" WHERE id = actor FOR SHARE;
  IF NOT FOUND THEN
    denied := 'forbidden';
  ELSE
    changed_at := clock_timestamp() AT TIME ZONE 'UTC';
    SELECT s.reason INTO reason FROM public."UserSuspension" s
      WHERE s."userId" = actor AND s."liftedAt" IS NULL
        AND (s."expiresAt" IS NULL OR s."expiresAt" > changed_at)
      ORDER BY s."createdAt" DESC LIMIT 1;
    IF FOUND THEN denied := 'suspended'; END IF;
  END IF;

  IF denied IS NOT NULL THEN
    RETURN QUERY SELECT n::integer, id, denied, reason
      FROM unnest(p_ids) WITH ORDINALITY ids(id, n);
    RETURN;
  END IF;

  targets := ARRAY(
    SELECT id FROM public."Comment"
    WHERE "userId" = actor AND id = ANY(p_ids) AND status = 'active'
    ORDER BY id FOR UPDATE
  );
  IF cardinality(targets) > 0 THEN
    changed_at := clock_timestamp() AT TIME ZONE 'UTC';
    WITH deleted AS (
      UPDATE public."Comment" SET status = 'deleted', "deletedAt" = changed_at, "updatedAt" = changed_at
        WHERE "userId" = actor AND id = ANY(targets) AND status = 'active'
        RETURNING id
    )
    SELECT array_agg(id) INTO removed FROM deleted;
  END IF;

  -- RLS determines which failures the caller may distinguish from absence.
  RETURN QUERY
    SELECT r.n::integer, r.id,
      CASE WHEN r.id = ANY(removed) THEN NULL
           WHEN c.id IS NULL THEN 'not_found'
           WHEN c."userId" = actor THEN 'locked'
           ELSE 'forbidden' END, NULL::text
    FROM unnest(p_ids) WITH ORDINALITY r(id, n)
    LEFT JOIN public."Comment" c ON c.id = r.id;
END
$fn$;

REVOKE ALL ON FUNCTION public.change_todos(text, text[], boolean[]),
  public.delete_own_comments(text[]) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.change_todos(text, text[], boolean[]),
      public.delete_own_comments(text[]) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
