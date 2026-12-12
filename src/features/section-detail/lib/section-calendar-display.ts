import type { SectionCalendarEvent } from "./section-detail-calendar-events";

export function sectionLectures(events: SectionCalendarEvent[]) {
  return events.filter((event) => event.kind === "class");
}

/** Row spans cover adjacent lessons only. Missing week or date values stand alone. */
export function sectionLessonRows(events: SectionCalendarEvent[]) {
  const rows = sectionLectures(events).map((event) => ({
    event,
    week: event.week,
    time: event.time,
    weekSpan: 1,
    timeSpan: 1,
  }));
  for (let i = rows.length - 2; i >= 0; i--) {
    const row = rows[i];
    const next = rows[i + 1];
    if (!row.week || row.week !== next.week) continue;
    row.weekSpan += next.weekSpan;
    next.weekSpan = 0;
    if (
      row.event.dateKey &&
      row.event.dateKey === next.event.dateKey &&
      row.time &&
      row.time === next.time
    ) {
      row.timeSpan += next.timeSpan;
      next.timeSpan = 0;
    }
  }
  return rows;
}
