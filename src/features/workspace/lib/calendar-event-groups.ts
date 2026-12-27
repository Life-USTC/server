import type { WorkspaceCalendarPreviewData } from "./workspace-controller-types";

function groupByDate<T extends { dateKey?: string | null }>(
  rows: readonly T[],
) {
  const days = new Map<string, T[]>();
  for (const row of rows) {
    const { dateKey } = row;
    if (dateKey == null) continue;
    const bucket = days.get(dateKey);
    if (bucket) bucket.push(row);
    else days.set(dateKey, [row]);
  }
  return days;
}

export function calendarEventsByDay(calendar: WorkspaceCalendarPreviewData) {
  const sessions = groupByDate(calendar.allSessions);
  const exams = groupByDate(calendar.allExams);
  const homeworks = groupByDate(calendar.semesterHomeworks);
  const todos = groupByDate(calendar.semesterTodos);
  return (day: string) => ({
    sessions: sessions.get(day) ?? [],
    exams: exams.get(day) ?? [],
    homeworks: homeworks.get(day) ?? [],
    todos: todos.get(day) ?? [],
  });
}
