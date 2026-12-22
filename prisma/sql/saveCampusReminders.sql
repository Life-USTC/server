-- @param $1:userId
-- @param $2:now
-- @param {String} $3:reminders
INSERT INTO
  "CampusNotification" AS n (
    id,
    "userId",
    kind,
    title,
    body,
    "bodyEn",
    href,
    "dedupeKey",
    "sourceId",
    "cursorId",
    "coveredAt",
    "startsAt",
    "endsAt",
    location,
    "roomCode",
    "createdAt",
    "expiresAt"
  )
SELECT
  gen_random_uuid()::text,
  $1,
  r.kind,
  r.title,
  r.body,
  r."bodyEn",
  r.href,
  r."dedupeKey",
  r."sourceId",
  r."cursorId",
  CASE
    WHEN r."startsAt" > r."coveredAt"
    AND r."startsAt" <= r."coveredAt" + public.campus_reminder_lead (r.kind) THEN r."coveredAt"
  END,
  r."startsAt",
  r."endsAt",
  r.location,
  r."roomCode",
  $2,
  r."startsAt"
FROM
  jsonb_to_recordset($3::jsonb) AS r (
    kind text,
    title text,
    body text,
    "bodyEn" text,
    href text,
    "dedupeKey" text,
    "sourceId" text,
    "cursorId" text,
    "coveredAt" timestamp,
    "startsAt" timestamp,
    "endsAt" timestamp,
    location text,
    "roomCode" text
  )
  -- Confirm the selected deadline is still current and hold it until the
  -- notice commits. Later edits withdraw the notice in their own transaction.
WHERE
  r.kind <> 'todo_due'
  OR EXISTS (
    SELECT
      1
    FROM
      "Todo" t
    WHERE
      t.id = r."sourceId"
      AND t."userId" = $1
      AND NOT t.completed
      AND t."dueAt" = r."startsAt"
    FOR SHARE
  )
ON CONFLICT ("userId", "dedupeKey") DO UPDATE
SET
  title = EXCLUDED.title,
  body = EXCLUDED.body,
  "bodyEn" = EXCLUDED."bodyEn",
  href = EXCLUDED.href,
  "sourceId" = EXCLUDED."sourceId",
  "cursorId" = EXCLUDED."cursorId",
  "endsAt" = EXCLUDED."endsAt",
  location = EXCLUDED.location,
  "roomCode" = EXCLUDED."roomCode",
  "expiresAt" = EXCLUDED."expiresAt",
  "coveredAt" = CASE
    WHEN n."cursorId" IS DISTINCT FROM EXCLUDED."cursorId" THEN EXCLUDED."coveredAt"
    ELSE coalesce(EXCLUDED."coveredAt", n."coveredAt")
  END
WHERE
  (
    n.title,
    n.body,
    n."bodyEn",
    n.href,
    n."sourceId",
    n."cursorId",
    n."endsAt",
    n.location,
    n."roomCode",
    n."expiresAt"
  ) IS DISTINCT FROM (
    EXCLUDED.title,
    EXCLUDED.body,
    EXCLUDED."bodyEn",
    EXCLUDED.href,
    EXCLUDED."sourceId",
    EXCLUDED."cursorId",
    EXCLUDED."endsAt",
    EXCLUDED.location,
    EXCLUDED."roomCode",
    EXCLUDED."expiresAt"
  )
  OR (
    EXCLUDED."coveredAt" IS NOT NULL
    AND n."coveredAt" IS DISTINCT FROM EXCLUDED."coveredAt"
  )
