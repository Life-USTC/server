-- @param $1:userId
-- @param $2:now
WITH
  sections AS (
    SELECT
      c.entity,
      c.id AS cursor,
      s."jwId",
      s.code,
      co."nameCn" AS course,
      CASE
        WHEN t.id IS NOT NULL THEN t."nameCn"
      END AS semester
    FROM
      "NotificationCursor" c
      JOIN "Section" s ON s.id = CASE
        WHEN c.topic = 'section' THEN c.entity::int
      END
      JOIN "Course" co ON co.id = s."courseId"
      LEFT JOIN "Semester" t ON t.id = s."semesterId"
    WHERE
      c.topic = 'section'
      AND c."userId" = $1
  )
SELECT
  s.*,
  r.*
FROM
  sections s
  FULL JOIN public.campus_reminder_candidates ($2::timestamp) r ON r.section = s.entity
