import {
  sectionDetailHomeworkPath,
  sectionDetailPagePath,
} from "@/features/section-detail/lib/section-detail-tab";
import type { Prisma } from "@/generated/prisma/client";
import {
  addShanghaiTime,
  formatShanghaiDate,
} from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";
import { todoDetailHref } from "../lib/workspace-nav";
import {
  type CampusNotice,
  campusTime,
  displayInstant,
  placeLabel,
  reminderKey,
  type SectionLabel,
  sectionTitle,
} from "./section-notification-state";

const DAY = 24 * 60 * 60 * 1000;
const HALF_HOUR = 30 * 60 * 1000;

type Candidate = {
  kind: "class_start" | "exam_start" | "homework_due" | "todo_due";
  id: string;
  key: string;
  section: string | null;
  title: string | null;
  date: string | null;
  start: number | null;
  end: number | null;
  due: Date | null;
  place: string | null;
  roomCode: string | null;
};

export type SavedSection = SectionLabel & { entity: string; cursor: string };

export async function savedSections(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const rows = await tx.$queryRaw<SavedSection[]>`
    SELECT c.entity, c.id AS cursor, s."jwId", s.code, co."nameCn" AS course, t."nameCn" AS semester
    FROM "NotificationCursor" c
    JOIN "Section" s ON s.id = CASE WHEN c.topic='section' THEN c.entity::int END
    JOIN "Course" co ON co.id = s."courseId"
    LEFT JOIN "Semester" t ON t.id = s."semesterId"
    WHERE c.topic='section' AND c."userId" = ${userId}
  `;
  return new Map(rows.map((row) => [row.entity, row]));
}

export async function campusReminders(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
  sections: Map<string, SavedSection>,
  covers: Map<string, Date>,
) {
  const tomorrow = new Date(now.getTime() + DAY);
  const today = formatShanghaiDate(now);
  const through = formatShanghaiDate(tomorrow);
  // Date-only and HHMM columns are local campus time. Deadlines, in
  // contrast, are instants. Bound each source before constructing the union.
  const rows = await tx.$queryRaw<Candidate[]>`
    WITH active AS MATERIALIZED (
      SELECT s.id, f.kind FROM "UserSectionSubscription" f
      JOIN "Section" s ON s.id=f."sectionId"
      WHERE f."userId"=${userId} AND s."retiredAt" IS NULL
    )
    SELECT 'class_start' AS kind, a.id::text AS id, a.id::text AS key, a.id::text AS section,
      NULL::text AS title, s.date::text AS date, s."startTime" AS start, s."endTime" AS end,
      NULL::timestamp AS due,
      COALESCE(NULLIF(trim(s."customPlace"),''),concat_ws(' ', p."nameCn", b."nameCn", r."nameCn")) AS place,
      CASE WHEN NULLIF(trim(s."customPlace"),'') IS NULL THEN r.code END AS "roomCode"
    FROM active a JOIN "Schedule" s ON s."sectionId"=a.id
    LEFT JOIN "Room" r ON r.id=s."roomId"
    LEFT JOIN "Building" b ON b.id=r."buildingId"
    LEFT JOIN "Campus" p ON p.id=b."campusId"
    WHERE s.date BETWEEN ${today}::date AND ${formatShanghaiDate(new Date(now.getTime() + HALF_HOUR))}::date
    UNION ALL
    SELECT 'exam_start', e.id::text, e."jwId"::text, a.id::text, NULL, e."examDate"::text,
      e."startTime", e."endTime", NULL,
      (SELECT string_agg(DISTINCT trim(r.room),'、' ORDER BY trim(r.room))
        FROM "ExamRoom" r WHERE r."examId"=e.id AND trim(r.room)<>''), NULL
    FROM active a JOIN "Exam" e ON e."sectionId"=a.id
    WHERE e."examDate" BETWEEN ${today}::date AND ${through}::date AND e."startTime" IS NOT NULL
    UNION ALL
    SELECT 'homework_due', h.id, h.id, a.id::text, h.title, NULL, NULL, NULL, h."submissionDueAt", NULL, NULL
    FROM active a JOIN "Homework" h ON h."sectionId"=a.id
    WHERE h."deletedAt" IS NULL AND a.kind::text<>'teaching_assistant'
      AND h."submissionDueAt">${now} AND h."submissionDueAt"<=${tomorrow}
      AND NOT EXISTS (SELECT 1 FROM "HomeworkCompletion" x WHERE x."userId"=${userId} AND x."homeworkId"=h.id)
    UNION ALL
    SELECT 'todo_due', t.id, t.id, NULL, t.title, NULL, NULL, NULL, t."dueAt", NULL, NULL
    FROM "Todo" t WHERE t."userId"=${userId} AND NOT t.completed AND t."dueAt">${now} AND t."dueAt"<=${tomorrow}
    ORDER BY kind, id, start, place
  `;

  const notices = new Map<string, CampusNotice>();
  for (const row of rows) {
    const start = row.due ?? campusTime(row.date, row.start);
    if (
      !start ||
      start <= now ||
      start.getTime() - now.getTime() >
        (row.kind === "class_start" ? HALF_HOUR : DAY)
    )
      continue;
    const section = row.section ? sections.get(row.section) : null;
    if (!section && row.kind !== "todo_due") continue;
    const dedupeKey = reminderKey(row.kind, row.key, start);
    const common = {
      userId,
      dedupeKey,
      kind: row.kind,
      sourceId: row.id,
      cursorId: section?.cursor ?? null,
      startsAt: start,
      expiresAt: start,
      createdAt: now,
      coveredAt: covers.get(dedupeKey) ?? null,
    };
    if (row.due) {
      notices.set(dedupeKey, {
        ...common,
        title: row.title ?? "",
        body: [
          section && sectionTitle(section),
          `截止于 ${displayInstant(start)}`,
        ]
          .filter(Boolean)
          .join("\n"),
        bodyEn: [
          section && sectionTitle(section),
          `Due ${displayInstant(start)}`,
        ]
          .filter(Boolean)
          .join("\n"),
        href: section
          ? sectionDetailHomeworkPath(section.jwId, { homeworkId: row.id })
          : todoDetailHref(row.id),
      });
    } else if (section) {
      const exam = row.kind === "exam_start";
      const clock = campusTime(row.date, row.end);
      const end =
        clock && clock < start ? addShanghaiTime(clock, 1, "day") : clock;
      const time =
        displayInstant(start) +
        (end
          ? `–${end !== clock ? displayInstant(end) : formatTime(row.end)}`
          : "");
      const previous = notices.get(dedupeKey);
      // Parallel groups can meet at the same time. Don't imply a personal
      // assignment (or attach a single map) when more than one room is listed.
      const location = placeLabel([
        previous?.location ?? null,
        row.place,
        row.roomCode,
      ]);
      const roomCode =
        previous && previous.roomCode !== row.roomCode ? null : row.roomCode;
      notices.set(dedupeKey, {
        ...common,
        title: sectionTitle(section),
        location,
        roomCode,
        endsAt: end,
        body: `${time} · ${location ?? "地点待定"}${exam ? "\n以上为本班考场，个人分配请以校方为准。" : ""}`,
        bodyEn: `${time} · ${location ?? "Venue TBD"}${exam ? "\nCheck your official seat assignment." : ""}`,
        href: sectionDetailPagePath(section.jwId, exam ? "exams" : "schedule"),
      });
    }
  }
  return [...notices.values()];
}
