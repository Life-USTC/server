BEGIN;

CREATE FUNCTION public.lock_homework_deletion() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('life-ustc-homework-deletion'), hashtext(OLD.id));
  RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION public.lock_homework_deletion() FROM PUBLIC;
CREATE TRIGGER lock_homework_deletion
BEFORE UPDATE OF "deletedAt" ON public."Homework"
FOR EACH ROW WHEN (OLD."deletedAt" IS DISTINCT FROM NEW."deletedAt")
EXECUTE FUNCTION public.lock_homework_deletion();

CREATE OR REPLACE FUNCTION public.set_homework_completions(p_items jsonb)
RETURNS TABLE (
  position_no integer,
  homework_id text,
  completed boolean,
  completed_at timestamp,
  error_code text
)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  actor text := NULLIF(current_setting('app.user_id', true), '');
  additions text[];
  removals text[];
  deleted text[];
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'User context required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100
    OR (SELECT count(DISTINCT item->>'homeworkId')
        FROM jsonb_array_elements(p_items) AS input(item)
        WHERE jsonb_typeof(item->'completed') = 'boolean'
          AND jsonb_typeof(item->'homeworkId') = 'string'
          AND btrim(item->>'homeworkId') <> '') <> jsonb_array_length(p_items)
  THEN
    RAISE EXCEPTION 'Invalid or duplicate homework completion' USING ERRCODE = '22023';
  END IF;

  -- Order overlapping complete/reopen sets before reading their targets. The
  -- next statement gets a fresh snapshot after a concurrent writer commits.
  PERFORM pg_advisory_xact_lock(hashtext('life-ustc-homework-completion'), hashtext(actor));

  -- Row locks use the Homework UPDATE policy, which excludes suspended readers.
  -- Private completion stays available to them. Readers share these locks across
  -- owners, and a deletion takes the matching exclusive lock until commit.
  PERFORM pg_advisory_xact_lock_shared(hashtext('life-ustc-homework-deletion'), target)
  FROM (
    SELECT DISTINCT hashtext(item->>'homeworkId') AS target
    FROM jsonb_array_elements(p_items) AS input(item)
    ORDER BY target
  ) AS targets;

  -- At READ COMMITTED this statement sees any deletion we just waited for.
  SELECT
    array_agg(h.id) FILTER (WHERE h."deletedAt" IS NULL AND input.completed),
    array_agg(h.id) FILTER (WHERE h."deletedAt" IS NULL AND NOT input.completed),
    array_agg(h.id) FILTER (WHERE h."deletedAt" IS NOT NULL)
  INTO additions, removals, deleted
  FROM jsonb_to_recordset(p_items) AS input("homeworkId" text, completed boolean)
  JOIN public."Homework" AS h ON h.id = input."homeworkId";

  DELETE FROM public."HomeworkCompletion"
  WHERE "userId" = actor AND "homeworkId" = ANY(removals);

  INSERT INTO public."HomeworkCompletion" ("userId", "homeworkId", "completedAt")
  SELECT actor, id, clock_timestamp() AT TIME ZONE 'UTC' FROM unnest(additions) AS ids(id)
  ON CONFLICT ("userId", "homeworkId") DO NOTHING;

  -- Read back stored times, including pre-existing rows skipped by ON CONFLICT.
  RETURN QUERY
  SELECT input.n::integer, input.id, input.requested,
    CASE WHEN input.id = ANY(additions) THEN saved."completedAt" END,
    CASE
      WHEN input.id = ANY(deleted) THEN 'deleted'
      WHEN input.id = ANY(additions) OR input.id = ANY(removals) THEN NULL
      ELSE 'not_found'
    END
  FROM (
    SELECT n, item->>'homeworkId' AS id, (item->>'completed')::boolean AS requested
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS items(item, n)
  ) AS input
  LEFT JOIN public."HomeworkCompletion" AS saved
    ON saved."userId" = actor AND saved."homeworkId" = input.id;
END
$function$;

COMMIT;
