import { listUserCalendarEvents } from "@/features/calendar/server/calendar-events";
import {
  homeworkCalendarItem,
  personalCalendarItem,
  todoCalendarItem,
} from "@/features/calendar/server/personal-calendar-item";
import { getCurrentSemester } from "@/features/catalog/server/academic-metadata-read-model";
import { attachHomeworkCompletionRequired } from "@/features/homeworks/lib/homework-completion-state";
import type { SubscriptionKind } from "@/features/subscriptions/lib/subscription-kind";
import { listPendingHomeworkDeadlines } from "@/features/subscriptions/server/subscription-homework-list";
import { listTodoSnapshots } from "@/features/todos/server/todo-service";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  addShanghaiTime,
  startOfShanghaiDay,
} from "@/lib/time/shanghai-format";
import { buildActionableOverviewProjection } from "./actionable-overview-projection";
import { getWorkspaceUserContext } from "./workspace-user-context";

export async function getActionableOverview(
  userId: string,
  {
    atTime = new Date(),
    locale = DEFAULT_LOCALE,
  }: { atTime?: Date; locale?: AppLocale } = {},
) {
  const dateFrom = startOfShanghaiDay(atTime);
  const dateTo = addShanghaiTime(dateFrom, 7, "day");
  const [events, homeworks, todos, workspace, currentSemester] =
    await Promise.all([
      listUserCalendarEvents(userId, {
        atTime,
        dateFrom,
        dateTo,
        // The complete pending lists below already include this week's deadlines.
        types: ["schedule", "exam", "young_event"],
        sectionContext: "compact",
        locale,
      }),
      listPendingHomeworkDeadlines(userId, atTime),
      listTodoSnapshots({ where: { userId, completed: false } }),
      getWorkspaceUserContext(userId),
      getCurrentSemester(atTime),
    ]);
  const sections = workspace?.subscribedSections ?? [];
  const kinds =
    workspace?.subscriptionKinds?.kinds ?? new Map<number, SubscriptionKind>();
  return {
    anchor: {
      atTime: toShanghaiIsoString(atTime),
      dateFrom: toShanghaiIsoString(dateFrom),
      dateTo: toShanghaiIsoString(dateTo),
    },
    ...buildActionableOverviewProjection({
      atTime,
      events: events.map((event) => personalCalendarItem(event, kinds, locale)),
      pendingDeadlines: [
        ...attachHomeworkCompletionRequired(homeworks, kinds).map((homework) =>
          homeworkCalendarItem(homework, kinds),
        ),
        ...todos.map(todoCalendarItem),
      ],
    }),
    subscriptions: {
      totalCount: sections.length,
      currentSemesterCount: sections.filter(
        (section) => section.semesterId === currentSemester?.id,
      ).length,
      currentSemester: currentSemester
        ? {
            id: currentSemester.id,
            nameCn: currentSemester.nameCn,
            startDate: toShanghaiIsoString(currentSemester.startDate),
            endDate: toShanghaiIsoString(currentSemester.endDate),
          }
        : null,
    },
  };
}
