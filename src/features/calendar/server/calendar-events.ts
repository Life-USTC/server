import type { UserMemberships } from "@/features/subscriptions/server/subscription-memberships";
import type { SubscribedSectionContext } from "@/features/subscriptions/server/subscription-read-model";
import { listSubscribedYoungCalendarEvents } from "@/features/young/server/young-calendar-service";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";
import {
  mapExamCalendarEvent,
  mapHomeworkCalendarEvent,
  mapScheduleCalendarEvent,
  mapTodoCalendarEvent,
} from "./calendar-event-mappers";
import {
  type CalendarEventType,
  loadCalendarEventSources,
} from "./calendar-event-sources";
import {
  isWithinExactWindow,
  resolveCalendarEventWindow,
} from "./calendar-event-window";

export async function listUserCalendarEvents(
  userId: string,
  {
    locale = DEFAULT_LOCALE,
    dateFrom,
    dateTo,
    dateFromIsDateOnly = false,
    dateToIsDateOnly = false,
    dateToInclusive = false,
    eventWindowMode = "overlap",
    memberships,
    sectionContext = "full",
    atTime,
    types,
  }: {
    locale?: string;
    dateFrom?: Date | null;
    dateTo?: Date | null;
    dateFromIsDateOnly?: boolean;
    dateToIsDateOnly?: boolean;
    dateToInclusive?: boolean;
    eventWindowMode?: "overlap" | "start";
    memberships?: UserMemberships;
    sectionContext?: SubscribedSectionContext;
    atTime?: Date;
    types?: readonly CalendarEventType[];
  } = {},
) {
  const {
    calendarDateEnd,
    calendarDateStart,
    includeWindowEnd,
    windowEnd,
    windowStart,
  } = resolveCalendarEventWindow({
    dateFrom,
    dateFromIsDateOnly,
    dateTo,
    dateToInclusive,
    dateToIsDateOnly,
  });
  // An owner can change a subscription and its catalog data together.
  // Keep every event source on the snapshot that selected the memberships.
  const [{ exams, homeworkItems, schedules, todos }, youngEvents] =
    await withUserDbReadSnapshot(userId, () =>
      Promise.all([
        loadCalendarEventSources({
          calendarDateEnd,
          calendarDateStart,
          includeWindowEnd,
          includeOvernightExams: eventWindowMode === "overlap",
          locale,
          now: atTime,
          memberships,
          sectionContext,
          types,
          userId,
          windowEnd,
          windowStart,
        }),
        !types || types.includes("young_event")
          ? listSubscribedYoungCalendarEvents(
              userId,
              windowStart,
              windowEnd,
              includeWindowEnd,
            )
          : [],
      ]),
    );
  const events = [
    ...youngEvents,
    ...schedules.map((schedule) => mapScheduleCalendarEvent(schedule)),
    ...homeworkItems.map((homework) => mapHomeworkCalendarEvent(homework)),
    ...exams.map((exam) => mapExamCalendarEvent(exam)),
    ...todos.map((todo) => mapTodoCalendarEvent(todo)),
  ];

  return events
    .filter((event) =>
      isWithinExactWindow(
        { start: event.filterStart, end: event.filterEnd },
        windowStart,
        windowEnd,
        includeWindowEnd,
        eventWindowMode,
      ),
    )
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(
      ({
        filterStart: _filterStart,
        filterEnd,
        sortKey: _sortKey,
        ...event
      }) =>
        event.type === "exam"
          ? event
          : {
              ...event,
              endsAt: filterEnd ? toShanghaiIsoString(filterEnd) : null,
            },
    );
}
