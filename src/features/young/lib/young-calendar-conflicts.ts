import { activityRowId } from "@/features/activities/lib/directory-display";
import type { ActivityCalendarEvent } from "@/features/activities/server/directory";
import type { CalendarConflictInterval } from "@/features/calendar/lib/calendar-conflict-interval";
import type { PersonalCalendarItem } from "@/features/calendar/lib/personal-calendar-client";

export type YoungCalendarConflicts = ReadonlyMap<
  string,
  readonly CalendarConflictInterval[]
>;

/** Only the sessions that overlap a known calendar interval get a warning. */
export function youngCalendarConflicts(
  events: readonly ActivityCalendarEvent[],
  personal: readonly PersonalCalendarItem[],
): YoungCalendarConflicts {
  const conflicts = new Map<string, CalendarConflictInterval[]>();
  const occupied: {
    activityId: PersonalCalendarItem["youngId"];
    start: number;
    end: number;
  }[] = [];
  for (const item of personal) {
    if (
      item.hasTime === false ||
      !["schedule", "exam", "young_event"].includes(item.type)
    )
      continue;
    for (const interval of item.conflictIntervals ?? []) {
      const start = Date.parse(interval.startAt);
      const end = Date.parse(interval.endAt);
      if (start < end) occupied.push({ activityId: item.youngId, start, end });
    }
  }
  if (!occupied.length) return conflicts;

  for (const event of events) {
    const id = activityRowId(event);
    const matches = event.conflictIntervals?.filter((slot) => {
      const start = Date.parse(slot.startAt);
      const end = Date.parse(slot.endAt);
      return (
        start < end &&
        occupied.some(
          (other) =>
            id !== other.activityId && start < other.end && end > other.start,
        )
      );
    });
    if (matches?.length) conflicts.set(id, matches);
  }
  return conflicts;
}
