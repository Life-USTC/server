BEGIN;

-- Navigation and overview already know the active sections and the viewer's
-- role in each one. Preserve that snapshot. These invoker functions are
-- parsed at creation and can be inlined into their callers' section joins.
CREATE FUNCTION public.pending_section_homeworks(
  p_section integer, p_kind public."SubscriptionKind", p_at timestamptz
) RETURNS TABLE (id text, "submissionDueAt" timestamp, "createdAt" timestamp)
LANGUAGE sql STABLE SECURITY INVOKER
BEGIN ATOMIC
  SELECT h.id, h."submissionDueAt", h."createdAt"
  FROM public."Homework" h
  WHERE h."sectionId" = p_section AND h."deletedAt" IS NULL
    AND NULLIF(current_setting('app.user_id', true), '') IS NOT NULL
    AND (p_kind <> 'teaching_assistant' OR h."submissionDueAt" IS NULL
         OR h."submissionDueAt" > p_at AT TIME ZONE 'UTC')
    AND NOT EXISTS (
      SELECT FROM public."HomeworkCompletion" c
      WHERE c."userId" = NULLIF(current_setting('app.user_id', true), '')
        AND c."homeworkId" = h.id
    );
END;

CREATE FUNCTION public.upcoming_section_exams(p_section integer, p_at timestamptz)
RETURNS TABLE (id integer, "examDate" date, "startTime" integer, "jwId" bigint)
LANGUAGE sql STABLE SECURITY INVOKER
BEGIN ATOMIC
  -- Dates and HHMM values are campus wall time. An unknown end uses the
  -- last millisecond of its date. Only a strictly earlier end crosses midnight.
  WITH campus AS (
    SELECT p_at AT TIME ZONE 'Asia/Shanghai' AS local_time
  ), anchor AS (
    SELECT local_time::date AS today,
      local_time::time < time '23:59:59.999' AS before_day_end,
      extract(hour FROM local_time)::integer * 100 + extract(minute FROM local_time)::integer AS hhmm
    FROM campus
  )
  SELECT e.id, e."examDate", e."startTime", e."jwId"
  FROM public."Exam" e CROSS JOIN anchor a
  WHERE e."sectionId" = p_section AND (
    e."examDate" > a.today
    OR (e."examDate" = a.today AND (
      (e."endTime" IS NULL AND a.before_day_end)
      OR e."endTime" > a.hhmm OR e."endTime" < e."startTime"
    ))
    OR (e."examDate" = a.today - 1 AND e."endTime" < e."startTime" AND e."endTime" > a.hhmm)
  );
END;

-- Select bounded samples before joining display relations in the same snapshot.
CREATE FUNCTION public.read_workspace_agenda(p_at timestamptz, p_through timestamptz, p_take integer)
RETURNS TABLE (
  name text, image text, is_admin boolean, pending_count integer, due_count integer,
  schedule_count integer, exam_count integer, schedule_samples jsonb, exam_samples jsonb,
  due_homeworks jsonb
)
LANGUAGE sql STABLE SECURITY INVOKER
BEGIN ATOMIC
  WITH actor AS (
    SELECT NULLIF(current_setting('app.user_id', true), '') AS id
  ), sections AS MATERIALIZED (
    SELECT s.id, m.kind
    FROM public."UserSectionSubscription" m JOIN public."Section" s ON s.id = m."sectionId"
    WHERE m."userId" = (SELECT id FROM actor) AND s."retiredAt" IS NULL
  ), pending AS MATERIALIZED (
    SELECT h.*, s.id AS "sectionId", s.kind
    FROM sections s CROSS JOIN LATERAL public.pending_section_homeworks(s.id, s.kind, p_at) h
  ), due AS (
    SELECT * FROM pending
    WHERE "submissionDueAt" BETWEEN (p_at AT TIME ZONE 'UTC') AND (p_through AT TIME ZONE 'UTC')
  ), schedules AS (
    SELECT m.id, m."startTime", m."sectionId"
    FROM sections s JOIN public."Schedule" m ON m."sectionId" = s.id
    WHERE m.date = (p_at AT TIME ZONE 'Asia/Shanghai')::date
  ), exams AS (
    SELECT e.*, s.id AS "sectionId" FROM sections s CROSS JOIN LATERAL public.upcoming_section_exams(s.id, p_at) e
  ), schedule_page AS (
    SELECT * FROM schedules ORDER BY "startTime", id LIMIT least(greatest(p_take, 0), 50)
  ), exam_page AS (
    SELECT * FROM exams ORDER BY "examDate", "startTime", "jwId" LIMIT least(greatest(p_take, 0), 50)
  ), homework_page AS (
    SELECT * FROM due ORDER BY "submissionDueAt", "createdAt" DESC, id
    LIMIT least(greatest(p_take, 0), 50)
  ), catalog AS MATERIALIZED (
    -- Project the public fields of just the sampled sections once. The
    -- application localizes these names, including campus aliases.
    SELECT s.id, s."jwId", c."nameCn", c."nameEn", jsonb_build_object(
      'id', s.id, 'jwId', s."jwId", 'code', s.code,
      'course', jsonb_build_object('id', c.id, 'jwId', c."jwId", 'code', c.code,
                                   'nameCn', c."nameCn", 'nameEn', c."nameEn"),
      'semester', CASE WHEN t.id IS NOT NULL THEN jsonb_build_object(
        'id', t.id, 'jwId', t."jwId", 'code', t.code, 'nameCn', t."nameCn") END
    ) AS section
    FROM (
      SELECT "sectionId" FROM schedule_page
      UNION SELECT "sectionId" FROM exam_page
      UNION SELECT "sectionId" FROM homework_page
    ) selected
    JOIN public."Section" s ON s.id = selected."sectionId"
    JOIN public."Course" c ON c.id = s."courseId"
    LEFT JOIN public."Semester" t ON t.id = s."semesterId"
  )
  SELECT u.name, u.image, coalesce(u."isAdmin", false),
    (SELECT count(*)::integer FROM pending),
    (SELECT count(*)::integer FROM due),
    (SELECT count(*)::integer FROM schedules),
    (SELECT count(*)::integer FROM exams),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'date', m.date, 'weekday', m.weekday, 'startTime', m."startTime",
        'endTime', m."endTime", 'weekIndex', m."weekIndex", 'customPlace', m."customPlace",
        'section', s.section,
        'room', CASE WHEN r.id IS NOT NULL THEN jsonb_build_object(
          'id', r.id, 'jwId', r."jwId", 'nameCn', r."nameCn", 'nameEn', r."nameEn",
          'building', CASE WHEN b.id IS NOT NULL THEN jsonb_build_object(
            'id', b.id, 'jwId', b."jwId", 'nameCn', b."nameCn", 'nameEn', b."nameEn",
            'campus', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object(
              'id', c.id, 'jwId', c."jwId", 'nameCn', c."nameCn", 'nameEn', c."nameEn")
            END) END) END,
        'teacherParticipations', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'periods', p.periods, 'exerciseClass', p."exerciseClass",
            'teacher', jsonb_build_object('id', t.id, 'code', t.code,
              'nameCn', t."nameCn", 'nameEn', t."nameEn")
          ) ORDER BY t.id)
          FROM public."_ScheduleTeachers" p JOIN public."Teacher" t ON t.id = p."B"
          WHERE p."A" = m.id
        ), '[]'::jsonb)
      ) ORDER BY m."startTime", m.id)
      FROM schedule_page page JOIN public."Schedule" m ON m.id = page.id
      JOIN catalog s ON s.id = page."sectionId"
      LEFT JOIN public."Room" r ON r.id = m."roomId"
      LEFT JOIN public."Building" b ON b.id = r."buildingId"
      LEFT JOIN public."Campus" c ON c.id = b."campusId"
      WHERE p_take > 0
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'jwId', e."jwId", 'examDate', e."examDate",
        'startTime', e."startTime", 'endTime', e."endTime", 'examType', e."examType",
        'examMode', e."examMode", 'examTakeCount', e."examTakeCount", 'section', s.section,
        'examBatch', CASE WHEN b.id IS NOT NULL THEN jsonb_build_object(
          'id', b.id, 'nameCn', b."nameCn", 'nameEn', b."nameEn") END,
        'examRooms', coalesce((
          SELECT jsonb_agg(jsonb_build_object('id', r.id, 'room', r.room, 'count', r.count) ORDER BY r.id)
          FROM public."ExamRoom" r WHERE r."examId" = e.id
        ), '[]'::jsonb)
      ) ORDER BY e."examDate", e."startTime", e."jwId")
      FROM exam_page page JOIN public."Exam" e ON e.id = page.id
      JOIN catalog s ON s.id = page."sectionId"
      LEFT JOIN public."ExamBatch" b ON b.id = e."examBatchId"
      WHERE p_take > 0
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', h.id, 'sectionId', h."sectionId", 'kind', page.kind, 'title', h.title,
        'publishedAt', h."publishedAt" AT TIME ZONE 'UTC',
        'submissionStartAt', h."submissionStartAt" AT TIME ZONE 'UTC',
        'submissionDueAt', h."submissionDueAt" AT TIME ZONE 'UTC',
        'commentCount', coalesce(c.n, 0),
        'description', CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('content', d.content) END,
        'section', jsonb_build_object('jwId', s."jwId",
          'course', jsonb_build_object('nameCn', s."nameCn", 'nameEn', s."nameEn"))
      ) ORDER BY h."submissionDueAt", h."createdAt" DESC, h.id)
      FROM homework_page page JOIN public."Homework" h ON h.id = page.id
      JOIN catalog s ON s.id = page."sectionId"
      LEFT JOIN public."Description" d ON d."homeworkId" = h.id
      LEFT JOIN (
        SELECT "homeworkId", count(*) AS n FROM public."Comment"
        WHERE "homeworkId" IN (SELECT id FROM homework_page) AND status <> 'deleted'
        GROUP BY "homeworkId"
      ) c ON c."homeworkId" = h.id
      WHERE p_take > 0
    ), '[]'::jsonb)
  FROM actor a LEFT JOIN public."User" u ON u.id = a.id;
END;

REVOKE ALL ON FUNCTION public.pending_section_homeworks(integer, public."SubscriptionKind", timestamptz),
  public.upcoming_section_exams(integer, timestamptz),
  public.read_workspace_agenda(timestamptz, timestamptz, integer) FROM PUBLIC;
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'life_ustc_runtime') THEN
    GRANT EXECUTE ON FUNCTION public.pending_section_homeworks(integer, public."SubscriptionKind", timestamptz),
      public.upcoming_section_exams(integer, timestamptz),
      public.read_workspace_agenda(timestamptz, timestamptz, integer) TO life_ustc_runtime;
  END IF;
END
$grants$;

COMMIT;
