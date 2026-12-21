-- @param {String} $1:first
-- @param {String} $2:last
SELECT
  MIN(e."jwId")::text AS key,
  e."examDate"::text AS "day",
  e."startTime",
  e."endTime",
  e."examType",
  c.code,
  c."nameCn",
  c."nameEn",
  CASE
    WHEN term.id IS NOT NULL THEN term."nameCn"
  END AS semester,
  COUNT(DISTINCT s.id)::int AS "sectionCount"
FROM
  "Exam" e
  JOIN "Section" s ON s.id = e."sectionId"
  AND s."retiredAt" IS NULL
  JOIN "Course" c ON c.id = s."courseId"
  LEFT JOIN "Semester" term ON term.id = s."semesterId"
WHERE
  e."examDate" BETWEEN $1::date - 1 AND $2::date
GROUP BY
  e."examDate",
  e."startTime",
  e."endTime",
  e."examType",
  c.id,
  term.id
ORDER BY
  e."examDate",
  e."startTime",
  e."endTime",
  c.code,
  c.id,
  term.id,
  e."examType"
