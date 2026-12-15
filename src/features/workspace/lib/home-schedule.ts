import type { PersonalCalendarItem } from "@/features/calendar/lib/personal-calendar-client";
import { addCampusDays, toCampusDateKey } from "@/lib/time/campus-date";
import { calendarTimelineItemsForDay } from "./calendar-display-timeline";
import { calendarEventsForDay } from "./calendar-event-groups";
import { referenceDate } from "./overview-dates";
import { overviewDeadlineOverdue } from "./overview-deadline";
import {
  homeworksOverdueForOverview,
  pendingTodosForOverview,
  todosOverdueForOverview,
} from "./overview-filters";
import { buildOverviewStack } from "./overview-stack";
import { personalTimelineByDay } from "./personal-calendar-timeline";
import {
  buildWorkspaceAgendaDays,
  currentWorkspaceTimedEventKey,
  type WorkspaceTimelineItem,
  workspaceFocusItem,
  workspaceReferenceTime,
} from "./workspace-agenda";
import type {
  HomeViewerData,
  WorkspaceCalendarPreviewData,
} from "./workspace-controller-types";

export function homeSchedule(
  data: HomeViewerData,
  calendar: WorkspaceCalendarPreviewData,
  activities: PersonalCalendarItem[],
) {
  const todayKey = calendar.todayDate;
  const reference = referenceDate(data.referenceNow ?? calendar.referenceDate);
  const currentTime = workspaceReferenceTime(reference);
  const activityDays = personalTimelineByDay(
    activities,
    todayKey,
    addCampusDays(todayKey, 6),
  );
  const days = buildWorkspaceAgendaDays(todayKey, (key) => {
    const events = calendarEventsForDay(calendar, key);
    const items: WorkspaceTimelineItem[] = calendarTimelineItemsForDay(
      events,
      data.copy,
    );
    return [
      ...items
        .filter((item) => !item.done)
        .map((item) =>
          item.key.startsWith("session-")
            ? { ...item, label: data.copy.sectionDetail.classEvent }
            : item,
        ),
      ...(activityDays.get(key) ?? []).map((event) => ({
        ...event,
        label: data.copy.youngEvents.eventName,
      })),
    ];
  });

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
  data: HomeViewerData,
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
    overdue: past.map((item) => ({
      ...item,
      dateKey: dates.get(item.key) ?? "",
    })),
  });
  // Keep today's deadlines visible even with a long backlog from prior terms.
  stack.urgency.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  return stack;
}
