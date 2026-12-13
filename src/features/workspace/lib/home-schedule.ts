import {
  type PersonalCalendarItem,
  personalItemsForDay,
} from "@/features/young/lib/personal-calendar-client";
import { toCampusDateKey } from "@/lib/time/campus-date";
import { calendarTimelineItemsForDay } from "./calendar-display-timeline";
import { calendarEventsForDay } from "./calendar-event-groups";
import {
  homeworksOverdueForOverview,
  pendingTodosForOverview,
  referenceDate,
  todosOverdueForOverview,
} from "./overview";
import { overviewDeadlineOverdue } from "./overview-deadline";
import { buildOverviewStack } from "./overview-stack";
import {
  buildWorkspaceAgendaDays,
  currentWorkspaceTimedEventKey,
  workspaceFocusItem,
  workspaceReferenceTime,
} from "./workspace-agenda";
import type {
  SignedWorkspaceData,
  WorkspaceCalendarPreviewData,
} from "./workspace-controller-types";

export function homeSchedule(
  data: SignedWorkspaceData,
  calendar: WorkspaceCalendarPreviewData,
  activities: PersonalCalendarItem[],
) {
  const todayKey = calendar.todayDate;
  const reference = referenceDate(data.referenceNow ?? calendar.referenceDate);
  const currentTime = workspaceReferenceTime(reference);
  const days = buildWorkspaceAgendaDays({
    calendar,
    eventsForDay: calendarEventsForDay,
    locale: data.locale,
    startKey: todayKey,
    timelineItemsForDay: (events) =>
      calendarTimelineItemsForDay(events, data.copy).map((item) =>
        item.key.startsWith("session-")
          ? { ...item, label: data.copy.sectionDetail.classEvent }
          : item,
      ),
  });
  for (const day of days) {
    day.events = [
      ...day.events.filter((item) => !item.done),
      ...personalItemsForDay(activities, day.key).map((event) => ({
        ...event,
        label: data.copy.youngEvents.eventName,
      })),
    ].sort((a, b) => a.sort - b.sort);
  }

  const ongoing = activities
    .filter(
      (item) =>
        item.at &&
        item.endsAt &&
        Date.parse(item.at) <= reference.getTime() &&
        Date.parse(item.endsAt) > reference.getTime(),
    )
    .sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""))[0];
  const focus = workspaceFocusItem({
    currentEventKey:
      currentWorkspaceTimedEventKey(
        calendarEventsForDay(calendar, todayKey),
        currentTime,
      ) ?? ongoing?.id,
    currentTime,
    days,
    todayKey,
  });

  // The timeline only has minutes. Compare the original instants once per task.
  const overdue = new Set<string>();
  for (const item of data.overview?.pendingHomeworks ?? []) {
    if (
      overviewDeadlineOverdue({
        dueAt: item.submissionDueAt,
        completed: Boolean(item.completed || item.completion),
        completionRequired: item.completionRequired,
        reference,
      })
    )
      overdue.add(`homework-${item.id}`);
  }
  for (const item of data.todos ?? []) {
    if (
      overviewDeadlineOverdue({
        dueAt: item.dueAt,
        completed: item.completed,
        reference,
      })
    )
      overdue.add(`todo-${item.id}`);
  }

  return { todayKey, days, focus, overdue, currentTime };
}

export function homeWeek(
  data: SignedWorkspaceData,
  schedule: ReturnType<typeof homeSchedule>,
) {
  const homeworks = homeworksOverdueForOverview(data);
  const todos = todosOverdueForOverview(pendingTodosForOverview(data), data);
  const dates = new Map<string, string | null>([
    ...homeworks.map(
      (item) =>
        [`homework-${item.id}`, toCampusDateKey(item.submissionDueAt)] as const,
    ),
    ...todos.map(
      (item) => [`todo-${item.id}`, toCampusDateKey(item.dueAt)] as const,
    ),
  ]);
  const past = calendarTimelineItemsForDay(
    { sessions: [], exams: [], homeworks, todos },
    data.copy,
  );
  const stack = buildOverviewStack({
    days: schedule.days,
    focusKey: schedule.focus?.key,
    todayKey: schedule.todayKey,
    currentTime: schedule.currentTime,
    locale: data.locale,
    overdue: past.map((item) => ({
      ...item,
      dateKey: dates.get(item.key) ?? "",
    })),
  });
  // Keep today's deadlines visible even with a long backlog from prior terms.
  stack.urgency.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  return stack;
}
