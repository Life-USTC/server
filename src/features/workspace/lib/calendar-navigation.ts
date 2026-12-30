import {
  campusWeekStartKey,
  isCampusDateKey,
  isCampusMonthKey,
} from "@/lib/time/campus-date";
import type { WorkspaceCalendarData } from "./workspace-controller-types";

function semesterStart(calendar: WorkspaceCalendarData, today: string) {
  const range = calendar.semesterRange;
  if (!range || (range.first <= today && today <= range.last))
    return calendar.referenceDate ?? today;
  // A past term opens on the first class, exam or homework in that term.
  let first: string | undefined;
  for (const events of [
    calendar.allSessions,
    calendar.allExams,
    calendar.semesterHomeworks,
  ]) {
    for (const { dateKey } of events) {
      if (
        dateKey &&
        range.first <= dateKey &&
        dateKey <= range.last &&
        (!first || dateKey < first)
      )
        first = dateKey;
    }
  }
  return first ?? range.first;
}

export function selectedCalendarDay(
  params: Pick<URLSearchParams, "get">,
  calendar: WorkspaceCalendarData | null | undefined,
  today: string,
) {
  const view = params.get("calendarView");
  const requested = params.get("calendarDay");
  const reference =
    calendar?.activeCalendarSemesterId != null &&
    params.get("calendarSemester") === String(calendar.activeCalendarSemesterId)
      ? semesterStart(calendar, today)
      : (calendar?.referenceDate ?? today);

  // Existing bookmarks can specify a month or a week instead of a date.
  if (view === "week") {
    const week = params.get("calendarWeek");
    return campusWeekStartKey(isCampusDateKey(week) ? week : reference);
  }
  const day = isCampusDateKey(requested) ? requested : reference;
  if (view === "month") {
    const month = params.get("calendarMonth");
    const target = isCampusMonthKey(month) ? month : reference.slice(0, 7);
    if (!day.startsWith(target)) return `${target}-01`;
  }
  return day;
}
