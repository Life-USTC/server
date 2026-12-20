import { withHomeworkItemState } from "@/features/homeworks/server/homework-item-state";
import {
  getUserMemberships,
  type UserMemberships,
} from "@/features/subscriptions/server/subscription-memberships";
import {
  listSubscribedExams,
  listSubscribedHomeworks,
  listSubscribedSchedules,
  type SubscribedSectionContext,
} from "@/features/subscriptions/server/subscription-read-model";
import { listDueTodoSnapshots } from "@/features/todos/server/todo-service";
import { addShanghaiTime } from "@/lib/time/shanghai-format";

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
  includeOvernightExams,
  locale,
  now = new Date(),
  memberships,
  sectionContext = "full",
  types,
  userId,
  windowEnd,
  windowStart,
}: {
  calendarDateEnd: Date;
  calendarDateStart: Date;
  includeWindowEnd: boolean;
  includeOvernightExams: boolean;
  locale: string;
  now?: Date;
  memberships?: UserMemberships;
  sectionContext?: SubscribedSectionContext;
  types?: readonly CalendarEventType[];
  userId: string;
  windowEnd: Date;
  windowStart: Date;
}) {
  const includes = (type: CalendarEventType) => !types || types.includes(type);
  const subscriptions =
    includes("schedule") || includes("homework_due") || includes("exam")
      ? await getUserMemberships(userId, memberships)
      : undefined;
  const scopedSectionIds =
    subscriptions?.sections
      .filter((section) => section.retiredAt === null)
      .map((section) => section.id) ?? [];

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
          subscriptionKinds: subscriptions,
        })
      : [],
    includes("exam")
      ? listSubscribedExams(userId, {
          locale,
          // An exam that overlaps the first morning can start the previous day.
          dateFrom: includeOvernightExams
            ? addShanghaiTime(calendarDateStart, -1, "day")
            : calendarDateStart,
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
