import { selectCurrentSemesterFromList } from "@/features/catalog/lib/current-semester";
import {
  type UserMemberships,
  userMembershipsSql,
} from "@/features/subscriptions/server/subscription-memberships";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import type { WorkspaceNavigationSummary } from "@/lib/shell/shell-bootstrap";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  refreshUnreadCount,
  unreadNotificationsSql,
} from "./workspace-notification-service";
import {
  countWorkspaceStageQuery,
  markWorkspaceStageCountsUnknown,
  type WorkspaceStageCounter,
} from "./workspace-stage-analytics";

type NavigationSemester = {
  endDate: Date | null;
  id: number;
  startDate: Date | null;
};

export type WorkspaceNavigationAggregate = {
  unreadActivityNotificationsCount: number;
  calendarItemsCount: number;
  examsCount: number;
  highlightPendingHomeworks: boolean;
  pendingHomeworksCount: number;
  pendingTodosCount: number;
  subscribedSectionCount: number;
};

type WorkspaceNavigationCountRow = {
  unread_activity_notifications_count: bigint | null;
  calendar_items_count: bigint;
  exams_count: bigint;
  highlight_pending_homeworks: boolean;
  pending_homeworks_count: bigint;
  pending_todos_count: bigint;
  subscribed_section_count: bigint;
};

type AggregateOptions = {
  /** Already loaded by the workspace shell; avoids a second subscription read. */
  memberships?: UserMemberships;
  /** Already loaded by the workspace shell; avoids a second semester read. */
  semesters?: readonly NavigationSemester[];
  /** The workspace todo tab already derives this count from its loaded rows. */
  skipPendingTodosCount?: boolean;
  stageCounter?: WorkspaceStageCounter;
};

async function loadNavigationAggregate(
  tx: Prisma.TransactionClient,
  userId: string,
  referenceDate: Date,
  options: AggregateOptions = {},
): Promise<WorkspaceNavigationAggregate> {
  const referenceNow = shanghaiDayjs(referenceDate);
  // Exam.examDate is a SQL DATE. Bind calendar-date keys rather than Shanghai
  // midnight instants, whose UTC date is the previous calendar day.
  const todayDate = referenceNow.format("YYYY-MM-DD");
  const yesterdayDate = referenceNow.subtract(1, "day").format("YYYY-MM-DD");
  const beforeDayEnd = referenceNow.isBefore(referenceNow.endOf("day"));
  const todayStart = referenceNow.startOf("day").toDate();
  const tomorrowStart = referenceNow.add(1, "day").startOf("day").toDate();
  const semesters =
    options.semesters ??
    (await (async () => {
      countWorkspaceStageQuery(options.stageCounter);
      return tx.semester.findMany({
        select: { id: true, startDate: true, endDate: true },
        orderBy: { startDate: "asc" },
      });
    })());
  const currentSemester = selectCurrentSemesterFromList(
    Array.from(semesters),
    referenceDate,
  );
  const semesterStart = currentSemester?.startDate
    ? shanghaiDayjs(currentSemester.startDate).startOf("day").toDate()
    : referenceNow.subtract(6, "month").startOf("day").toDate();
  const semesterEnd = currentSemester?.endDate
    ? shanghaiDayjs(currentSemester.endDate).endOf("day").toDate()
    : referenceNow.add(6, "month").endOf("day").toDate();
  const nowHHmm = referenceNow.hour() * 100 + referenceNow.minute();

  // The signed page already read these roles. A standalone navigation request
  // loads the same columns under the caller's RLS context. Passing an active
  // flag avoids a one-row estimate for IS NULL on a recordset without statistics.
  const subscriptions =
    options.memberships?.userId === userId
      ? Prisma.sql`
        SELECT id, "semesterId", active, kind
        FROM jsonb_to_recordset(${JSON.stringify(options.memberships.sections)}::jsonb)
          AS section(id int, "semesterId" int, active boolean, kind text)
      `
      : userMembershipsSql(userId);
  const pendingTodosCount = options.skipPendingTodosCount
    ? Prisma.sql`0`
    : Prisma.sql`(
        SELECT count(*)
        FROM "Todo" AS todo
        WHERE todo."userId" = ${userId}
          AND NOT todo.completed
      )`;

  countWorkspaceStageQuery(options.stageCounter);
  const [row] = await tx.$queryRaw<WorkspaceNavigationCountRow[]>`
    WITH subscribed_sections AS (${subscriptions}),
    active_sections AS (
      SELECT id AS "sectionId", "semesterId", kind FROM subscribed_sections WHERE active
    ),
    current_semester_sections AS (
      SELECT "sectionId" FROM active_sections
      WHERE "semesterId" = ${currentSemester?.id ?? null}
    ),
    pending_homeworks AS MATERIALIZED (
      SELECT section."semesterId", homework."submissionDueAt"
      FROM "Homework" AS homework
      JOIN active_sections AS section ON section."sectionId" = homework."sectionId"
      WHERE homework."deletedAt" IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM "HomeworkCompletion" AS completion
          WHERE completion."homeworkId" = homework.id
            AND completion."userId" = ${userId}
        )
        AND (
          section.kind <> 'teaching_assistant'
          OR homework."submissionDueAt" IS NULL
          OR homework."submissionDueAt" > ${referenceDate}
        )
    )
    SELECT
      ${unreadNotificationsSql(userId, referenceDate)}
        AS unread_activity_notifications_count,
      (SELECT count(*) FROM subscribed_sections) AS subscribed_section_count,
      ${pendingTodosCount} AS pending_todos_count,
      (SELECT count(*) FROM pending_homeworks)
        AS pending_homeworks_count,
      (
        SELECT COALESCE(
          bool_or(
            pending."submissionDueAt" >= ${todayStart}
            AND pending."submissionDueAt" < ${tomorrowStart}
          ),
          FALSE
        )
        FROM pending_homeworks AS pending
      ) AS highlight_pending_homeworks,
      (
        SELECT count(*)
        FROM "Exam" AS exam
        WHERE exam."sectionId" IN (
            SELECT "sectionId" FROM active_sections
          )
          AND (
            exam."examDate" > ${todayDate}::date
            OR (
              exam."examDate" = ${todayDate}::date
              AND (
                (exam."endTime" IS NULL AND ${beforeDayEnd})
                OR exam."endTime" > ${nowHHmm}
                OR exam."endTime" < exam."startTime"
              )
            )
            OR (
              exam."examDate" = ${yesterdayDate}::date
              AND exam."endTime" < exam."startTime"
              AND exam."endTime" > ${nowHHmm}
            )
          )
      ) AS exams_count,
      (
        (
          SELECT count(*)
          FROM "Schedule" AS schedule
          WHERE schedule."sectionId" IN (
              SELECT "sectionId" FROM current_semester_sections
            )
            AND schedule.date >= ${semesterStart}
            AND schedule.date <= ${semesterEnd}
        )
        + (
          SELECT count(*)
          FROM "Exam" AS exam
          WHERE exam."sectionId" IN (
              SELECT "sectionId" FROM current_semester_sections
            )
            AND (
              exam."examDate" IS NOT NULL
              OR exam."startTime" IS NOT NULL
              OR exam."endTime" IS NOT NULL
              OR exam."examType" IS NOT NULL
              OR exam."examTakeCount" IS NOT NULL
              OR exam."examMode" IS NOT NULL
              OR EXISTS (
                SELECT 1
                FROM "ExamRoom" AS room
                WHERE room."examId" = exam.id
                  AND (room.room <> '' OR room.count > 0)
              )
            )
        )
        + (
          SELECT count(*)
          FROM pending_homeworks AS homework
          WHERE homework."semesterId" = ${currentSemester?.id ?? null}
            AND homework."submissionDueAt" >= ${semesterStart}
            AND homework."submissionDueAt" <= ${semesterEnd}
        )
        + (
          SELECT count(*)
          FROM "Todo" AS todo
          WHERE todo."userId" = ${userId}
            AND NOT todo.completed
            AND todo."dueAt" >= ${semesterStart}
            AND todo."dueAt" <= ${semesterEnd}
        )
      ) AS calendar_items_count
  `;

  if (!row) {
    throw new Error("Workspace navigation summary query returned no row");
  }

  if (row.unread_activity_notifications_count === null)
    markWorkspaceStageCountsUnknown(options.stageCounter);
  return {
    unreadActivityNotificationsCount:
      row.unread_activity_notifications_count === null
        ? await refreshUnreadCount(userId, referenceDate)
        : Number(row.unread_activity_notifications_count),
    calendarItemsCount: Number(row.calendar_items_count),
    examsCount: Number(row.exams_count),
    highlightPendingHomeworks: Boolean(row.highlight_pending_homeworks),
    pendingHomeworksCount: Number(row.pending_homeworks_count),
    pendingTodosCount: Number(row.pending_todos_count),
    subscribedSectionCount: Number(row.subscribed_section_count),
  };
}

/**
 * Shared one-query navigation read model for the shell and workspace tabs.
 * Workspace callers pass the section/semester rows they already loaded so
 * this aggregate does not repeat those reads in a nested RLS context.
 */
export async function getWorkspaceNavigationAggregate(
  tx: Prisma.TransactionClient,
  userId: string,
  referenceDate: Date = new Date(),
  options: AggregateOptions = {},
) {
  return loadNavigationAggregate(tx, userId, referenceDate, options);
}

export async function getWorkspaceNavigationSummary(
  userId: string,
  referenceDate: Date = new Date(),
): Promise<WorkspaceNavigationSummary> {
  const aggregate = await withUserDbContext(userId, (tx) =>
    getWorkspaceNavigationAggregate(tx, userId, referenceDate),
  );

  return {
    userId,
    unreadActivityNotificationsCount:
      aggregate.unreadActivityNotificationsCount,
    calendarItemsCount: aggregate.calendarItemsCount,
    examsCount: aggregate.examsCount,
    pendingHomeworksCount: aggregate.pendingHomeworksCount,
    pendingTodosCount: aggregate.pendingTodosCount,
    subscribedSectionCount: aggregate.subscribedSectionCount,
  };
}
