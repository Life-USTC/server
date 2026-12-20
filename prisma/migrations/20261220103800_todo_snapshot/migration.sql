BEGIN;

-- The page has a filtered total. Summary counters cover the whole owner.
-- An overview also requests a second, independently limited deadline sample.
-- All three see the same statement snapshot, even beyond the last page.
CREATE FUNCTION public.read_todo_page(
  p_take integer, p_skip bigint, p_completed boolean, p_priority public."TodoPriority",
  p_after timestamp, p_before timestamp, p_now timestamp, p_due_through timestamp
) RETURNS TABLE (
  total integer, incomplete integer, completed_count integer, overdue integer, due_soon integer,
  due_sample boolean, id text, title text, content text, priority public."TodoPriority",
  completed boolean, "dueAt" timestamptz, "createdAt" timestamptz, "updatedAt" timestamptz
)
-- Bind object names at creation, while allowing PostgreSQL to inline each
-- caller's filters and skip samples with a zero limit.
LANGUAGE sql STABLE SECURITY INVOKER
BEGIN ATOMIC
  WITH owned AS NOT MATERIALIZED (
    SELECT t.*,
      (p_completed IS NULL OR t.completed = p_completed)
        AND (p_priority IS NULL OR t.priority = p_priority)
        AND (p_after IS NULL OR t."dueAt" >= p_after)
        AND (p_before IS NULL OR t."dueAt" < p_before) AS matches,
      NOT t.completed AND t."dueAt" BETWEEN p_now AND p_due_through AS due
    FROM public."Todo" t
    WHERE t."userId" = NULLIF(current_setting('app.user_id', true), '')
  ), counts AS (
    -- A page without a summary (p_now IS NULL) only counts matching rows.
    -- Keep the global counters on the owner/completion/deadline index even
    -- when a narrow range or priority uses a different plan for its total.
    SELECT CASE
      WHEN p_now IS NULL OR p_priority IS NOT NULL OR p_after IS NOT NULL OR p_before IS NOT NULL
        THEN (SELECT count(*)::integer FROM owned WHERE matches)
      ELSE count(*) FILTER (WHERE p_completed IS NULL OR completed = p_completed)::integer
    END AS total,
      count(*) FILTER (WHERE NOT completed)::integer AS incomplete,
      count(*) FILTER (WHERE completed)::integer AS completed_count,
      count(*) FILTER (WHERE NOT completed AND "dueAt" < p_now)::integer AS overdue,
      count(*) FILTER (WHERE due)::integer AS due_soon
    FROM owned WHERE p_now IS NOT NULL
  ), samples AS (
    (SELECT false AS due_sample, id, title, content, priority, completed, "dueAt", "createdAt", "updatedAt"
     FROM owned WHERE matches
     ORDER BY completed, "dueAt", "createdAt" DESC, id
     LIMIT least(greatest(p_take, 0), 200) OFFSET p_skip)
    UNION ALL
    (SELECT true, id, title, NULL, priority, completed, "dueAt", "createdAt", "updatedAt"
     FROM owned WHERE p_due_through IS NOT NULL AND due
     ORDER BY "dueAt", "createdAt" DESC, id
     LIMIT least(greatest(p_take, 0), 200))
  )
  SELECT c.*, s.due_sample, s.id, s.title, s.content, s.priority, s.completed,
    s."dueAt" AT TIME ZONE 'UTC', s."createdAt" AT TIME ZONE 'UTC', s."updatedAt" AT TIME ZONE 'UTC'
  FROM counts c LEFT JOIN samples s ON true
  ORDER BY s.due_sample, s.completed, s."dueAt", s."createdAt" DESC, s.id;
END;

REVOKE ALL ON FUNCTION public.read_todo_page(
  integer, bigint, boolean, public."TodoPriority", timestamp, timestamp, timestamp, timestamp
) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.read_todo_page(
      integer, bigint, boolean, public."TodoPriority", timestamp, timestamp, timestamp, timestamp
    ) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
