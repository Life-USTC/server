import type { WorkspaceCalendarPreviewData } from "./workspace-controller-types";

export function calendarEventsForDay(
  calendar: WorkspaceCalendarPreviewData,
  dayKey: string,
) {
  return {
    sessions: calendar.allSessions.filter(
      (session) => session.dateKey === dayKey,
    ),
    exams: calendar.allExams.filter((exam) => exam.dateKey === dayKey),
    homeworks: calendar.semesterHomeworks.filter(
      (homework) => homework.dateKey === dayKey,
    ),
    todos: calendar.semesterTodos.filter((todo) => todo.dateKey === dayKey),
  };
}
