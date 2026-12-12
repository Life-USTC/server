import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import { getCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import type { AppLocale } from "@/i18n/config";
import {
  assistantNextClass,
  assistantUpcomingDeadlines,
} from "./workspace-snapshot-events";
import { serializeAssistantSemester } from "./workspace-snapshot-helpers";
import { loadAssistantWorkspaceSnapshotData } from "./workspace-snapshot-queries";

export async function getAssistantWorkspaceNextClass(input: {
  userId: string;
  locale: AppLocale;
  dateFrom: Date;
  dateTo: Date;
}) {
  const [semester, events] = await Promise.all([
    getCurrentSemester(input.dateFrom),
    listUserCalendarEvents(input.userId, {
      locale: input.locale,
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      eventWindowMode: "start",
      types: ["schedule"],
    }),
  ]);
  return {
    nextClass: assistantNextClass(events, input.dateFrom),
    currentSemester: serializeAssistantSemester(semester),
  };
}

export async function getAssistantWorkspaceSnapshot(input: {
  userId: string;
  locale: AppLocale;
  dayLimit?: number;
  atTime?: Date;
}) {
  const now = input.atTime ?? new Date();
  const dayLimit = input.dayLimit ?? 7;
  const dateTo = new Date(now.getTime() + dayLimit * 24 * 60 * 60 * 1000);
  const {
    bus,
    currentSemester,
    currentSemesterSections,
    events,
    incompleteTodoCount,
    incompleteTodos,
    sectionIds,
    user,
  } = await loadAssistantWorkspaceSnapshotData({
    dateTo,
    locale: input.locale,
    now,
    userId: input.userId,
  });

  if (!user) {
    throw new Error(`User ${input.userId} not found`);
  }

  const nextClass = assistantNextClass(events, now);
  const upcomingDeadlines = assistantUpcomingDeadlines(events);

  return {
    user,
    currentSemester: serializeAssistantSemester(currentSemester),
    subscriptions: {
      totalCount: sectionIds.length,
      currentSemesterCount: currentSemesterSections.length,
      currentSemesterSections,
    },
    nextClass,
    upcomingDeadlines,
    upcomingEvents: events.slice(0, 10),
    todos: {
      incompleteCount: incompleteTodoCount,
      items: incompleteTodos,
    },
    bus,
  };
}
