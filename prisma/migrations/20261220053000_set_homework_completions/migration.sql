BEGIN;

CREATE FUNCTION public.set_homework_completions(p_items jsonb)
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

REVOKE ALL ON FUNCTION
  public.set_homework_completions(jsonb)
FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION
      public.set_homework_completions(jsonb)
    TO life_ustc_runtime;
  END IF;
END
$grants$;

-- A completion withdraws its reminder immediately. Rounding up to timestamp(3)
-- could otherwise leave the reminder live for part of the next millisecond.
CREATE OR REPLACE FUNCTION public.withdraw_workspace_reminder() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  changed_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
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

COMMIT;
