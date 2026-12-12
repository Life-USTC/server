import { examTiming } from "@/features/calendar/lib/exam-time";
import { toDateKey, weekStartFor } from "@/features/workspace/lib/calendar";
import type { CalendarExamEvent } from "@/features/workspace/lib/calendar-display-types";
import { formatCampusDate, toCampusDateKey } from "@/lib/time/campus-date";

export function workspaceOverviewWeekStart(
  overviewWeek: string | null | undefined,
  calendarReferenceDate: Date | string | null | undefined,
) {
  return weekStartFor(
    overviewWeek ??
      (calendarReferenceDate ? toCampusDateKey(calendarReferenceDate) : null) ??
      toDateKey(new Date()),
  );
}

export function overviewDayLabel(dayKey: string, locale?: string | string[]) {
  return formatCampusDate(dayKey, dayKey, locale, {
    month: "short",
    day: "numeric",
  });
}

export function overviewUpcomingExams<Exam extends CalendarExamEvent>(
  calendar: { allExams: Exam[] },
  referenceDate: Date,
) {
  return calendar.allExams
    .filter((exam) => {
      const timing = examTiming(exam.date, exam);
      return timing !== null && timing.completedAt > referenceDate;
    })
    .sort((left, right) => {
      const leftDate = left.date
        ? new Date(left.date).getTime()
        : Number.MAX_SAFE_INTEGER;
      const rightDate = right.date
        ? new Date(right.date).getTime()
        : Number.MAX_SAFE_INTEGER;
      if (leftDate !== rightDate) return leftDate - rightDate;
      return (left.startTime ?? 2400) - (right.startTime ?? 2400);
    });
}

export function calendarSemesterIndex(calendar: {
  activeCalendarSemesterId: number | null;
  calendarSemesterNavList: Array<{ id: number }>;
}) {
  return calendar.calendarSemesterNavList.findIndex(
    (semester) => semester.id === calendar.activeCalendarSemesterId,
  );
}
