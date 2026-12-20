import {
  scheduleTeacherContextSelect,
  sectionCatalogInclude,
} from "@/features/catalog/server/academic-query-includes";
import { serializeExamIdentity } from "@/features/catalog/server/exam-identity";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import { toCampusDatabaseDate } from "@/lib/time/campus-date";

// Calendar sources share one membership read. Keep the bounded time-range
// catalog lookups on the localized public client for the shared query cache.
const subscribedSectionContextInclude = {
  course: true,
  semester: true,
  campus: true,
  openDepartment: true,
} satisfies Prisma.SectionInclude;

export type SubscribedSectionContext = "compact" | "full";

export const subscribedScheduleInclude = {
  room: {
    include: {
      building: { include: { campus: true } },
      roomType: true,
    },
  },
  teacherParticipations: {
    select: {
      periods: true,
      exerciseClass: true,
      teacher: { select: scheduleTeacherContextSelect },
    },
    orderBy: { teacherId: "asc" },
  },
  section: { include: subscribedSectionContextInclude },
  scheduleGroup: true,
} satisfies Prisma.ScheduleInclude;

const subscribedExamInclude = {
  examBatch: true,
  examRooms: true,
  section: { include: subscribedSectionContextInclude },
} satisfies Prisma.ExamInclude;

type CalendarWindow = {
  sectionIds: readonly number[];
  locale: string;
  dateFrom: Date;
  dateTo: Date;
  sectionContext: SubscribedSectionContext;
};

function calendarSection(context: SubscribedSectionContext) {
  return {
    include:
      context === "full"
        ? sectionCatalogInclude
        : subscribedSectionContextInclude,
  };
}

export async function listCalendarSchedules({
  sectionIds,
  locale,
  dateFrom,
  dateTo,
  sectionContext,
}: CalendarWindow) {
  if (!sectionIds.length) return [];
  return getPrisma(locale).schedule.findMany({
    where: {
      sectionId: { in: [...sectionIds] },
      section: { retiredAt: null },
      date: {
        gte: toCampusDatabaseDate(dateFrom),
        lte: toCampusDatabaseDate(dateTo),
      },
    },
    include: {
      ...subscribedScheduleInclude,
      section: calendarSection(sectionContext),
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { id: "asc" }],
  });
}

export async function listCalendarExams({
  sectionIds,
  locale,
  dateFrom,
  dateTo,
  sectionContext,
}: CalendarWindow) {
  if (!sectionIds.length) return [];
  const exams = await getPrisma(locale).exam.findMany({
    where: {
      sectionId: { in: [...sectionIds] },
      section: { retiredAt: null },
      examDate: {
        gte: toCampusDatabaseDate(dateFrom),
        lte: toCampusDatabaseDate(dateTo),
      },
    },
    include: {
      ...subscribedExamInclude,
      section: calendarSection(sectionContext),
    },
    orderBy: [{ examDate: "asc" }, { startTime: "asc" }, { jwId: "asc" }],
  });
  return exams.map(serializeExamIdentity);
}
