import { withHomeworkItemState } from "@/features/homeworks/server/homework-item-state";
import {
  getActiveSubscribedSectionIds,
  listSubscribedExams,
  listSubscribedHomeworks,
  listSubscribedSchedules,
  type SubscribedSectionContext,
} from "@/features/subscriptions/server/subscription-read-model";
import { listDueTodoSnapshots } from "@/features/todos/server/todo-service";

export type CalendarEventType =
  | "schedule"
  | "homework_due"
  | "exam"
  | "todo_due"
  | "young_event";

export async function loadCalendarEventSources({
  calendarDateEnd,
  calendarDateStart,
  includeWindowEnd,
  locale,
  now = new Date(),
  sectionIds,
  sectionContext = "full",
  types,
  userId,
  windowEnd,
  windowStart,
}: {
  calendarDateEnd: Date;
  calendarDateStart: Date;
  includeWindowEnd: boolean;
  locale: string;
  now?: Date;
  sectionIds?: readonly number[];
  sectionContext?: SubscribedSectionContext;
  types?: readonly CalendarEventType[];
  userId: string;
  windowEnd: Date;
  windowStart: Date;
}) {
  const scopedSectionIds = await getActiveSubscribedSectionIds(
    userId,
    sectionIds,
  );
  const includes = (type: CalendarEventType) => !types || types.includes(type);

  const [schedules, homeworks, exams, todos] = await Promise.all([
    includes("schedule")
      ? listSubscribedSchedules(userId, {
          locale,
          dateFrom: calendarDateStart,
          dateTo: calendarDateEnd,
          sectionIds: scopedSectionIds,
          sectionContext,
        })
      : [],
    includes("homework_due")
      ? listSubscribedHomeworks(userId, {
          locale,
          completed: false,
          dueAtFrom: windowStart,
          dueAtTo: windowEnd,
          now,
          sectionIds: scopedSectionIds,
        })
      : [],
    includes("exam")
      ? listSubscribedExams(userId, {
          locale,
          dateFrom: calendarDateStart,
          dateTo: calendarDateEnd,
          includeDateUnknown: false,
          sectionIds: scopedSectionIds,
          sectionContext,
        })
      : [],
    includes("todo_due")
      ? listDueTodoSnapshots({
          completed: false,
          dueAtFrom: windowStart,
          dueAtTo: windowEnd,
          includeDueAtTo: includeWindowEnd,
          userId,
        })
      : [],
  ]);

  return {
    exams,
    homeworkItems: homeworks.length
      ? await withHomeworkItemState(homeworks, userId)
      : [],
    schedules,
    todos,
  };
}
