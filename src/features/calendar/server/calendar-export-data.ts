import type { Prisma } from "@/generated/prisma/client";
import {
  prisma,
  withUserDbContext,
  withUserDbReadSnapshot,
} from "@/lib/db/prisma";

import { withRuntimeDatabaseAdapter } from "@/lib/db/prisma-adapter";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";

const calendarCourse = { select: { nameCn: true, code: true } } as const;

export const sectionCalendarSelect = {
  id: true,
  jwId: true,
  semesterId: true,
  code: true,
  course: calendarCourse,
  schedules: {
    where: { date: { not: null } },
    select: {
      id: true,
      date: true,
      startTime: true,
      endTime: true,
      customPlace: true,
      experiment: true,
      room: { select: { code: true, nameCn: true } },
      teacherParticipations: {
        select: { teacher: { select: { nameCn: true, nameEn: true } } },
      },
    },
  },
  exams: {
    where: { examDate: { not: null } },
    select: {
      id: true,
      examDate: true,
      startTime: true,
      endTime: true,
      examType: true,
      examMode: true,
      examTakeCount: true,
      examRooms: { select: { room: true } },
    },
  },
} satisfies Prisma.SectionSelect;

export const homeworkCalendarSelect = {
  id: true,
  sectionId: true,
  submissionDueAt: true,
  title: true,
  isMajor: true,
  requiresTeam: true,
  description: { select: { content: true } },
} satisfies Prisma.HomeworkSelect;

export async function getIncompleteHomeworkCalendarItems(
  userId: string,
  sectionIds: number[],
  now = new Date(),
) {
  if (sectionIds.length === 0) return [];

  const teachingAssistantSubscription = {
    kind: "teaching_assistant",
    userId,
  } satisfies Prisma.UserSectionSubscriptionWhereInput;

  return withUserDbContext(userId, (tx) =>
    tx.homework.findMany({
      where: {
        deletedAt: null,
        sectionId: { in: sectionIds },
        submissionDueAt: { not: null },
        homeworkCompletions: { none: { userId } },
        OR: [
          { submissionDueAt: { gt: now } },
          {
            section: {
              sectionSubscriptions: { none: teachingAssistantSubscription },
            },
          },
        ],
      },
      select: homeworkCalendarSelect,
      orderBy: [{ submissionDueAt: "asc" }, { createdAt: "desc" }],
    }),
  );
}

export async function getSectionForCalendar(sectionJwId: number) {
  return prisma.section.findUnique({
    where: { jwId: sectionJwId },
    select: sectionCalendarSelect,
  });
}

export async function getSectionsForCalendar(sectionIds: number[]) {
  return prisma.section.findMany({
    where: {
      id: {
        in: sectionIds,
      },
      retiredAt: null,
    },
    select: sectionCalendarSelect,
  });
}

export async function getUserCalendarAccessRecord(userId: string) {
  const tx = getUserRlsTransactionClient();
  if (tx) {
    return tx.user.findUnique({
      where: { id: userId },
      select: { id: true, calendarFeedToken: true },
    });
  }
  return withRuntimeDatabaseAdapter("app", async (adapter) => {
    const result = await adapter.queryRaw({
      sql: 'SELECT "id", "calendarFeedToken" FROM "User" WHERE "id" = $1',
      args: [userId],
      argTypes: [{ scalarType: "string", arity: "scalar" }],
    });
    const row = result.rows[0] as [string, string | null] | undefined;
    return row ? { id: row[0], calendarFeedToken: row[1] } : null;
  });
}

export async function getUserCalendarRecord(userId: string) {
  return withUserDbReadSnapshot(userId, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        youngEventSubscriptions: {
          where: { event: { startAt: { not: null } } },
          select: {
            event: {
              select: {
                youngId: true,
                name: true,
                startAt: true,
                endAt: true,
                location: true,
                sourceMissing: true,
                lastSeenAt: true,
              },
            },
          },
        },
        sectionSubscriptions: {
          where: { section: { retiredAt: null } },
          select: {
            kind: true,
            sectionId: true,
            section: {
              select: sectionCalendarSelect,
            },
          },
        },
        todos: {
          where: {
            completed: false,
            dueAt: { not: null },
          },
          orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
          select: {
            id: true,
            title: true,
            content: true,
            dueAt: true,
            priority: true,
          },
        },
      },
    });
    if (!user) return null;
    const homeworks = await getIncompleteHomeworkCalendarItems(
      userId,
      user.sectionSubscriptions.map(({ sectionId }) => sectionId),
    );
    return { ...user, homeworks };
  });
}
