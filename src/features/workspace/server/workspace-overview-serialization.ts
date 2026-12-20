import type { OverviewData } from "@/features/workspace/server/workspace-overview-data";
import {
  calendarDateKey,
  workspaceHomeworkItem,
} from "@/features/workspace/server/workspace-page-server";

export function serializeWorkspaceOverview(overview: OverviewData) {
  const homeworkItems = new Map(
    [
      ...overview.dueToday,
      ...overview.dueWithin3Days,
      ...overview.incompleteHomeworks,
    ].map((homework) => [homework.id, homework]),
  );

  const calendarEvents = {
    todayDate: overview.todayStart.format("YYYY-MM-DD"),
    referenceDate: overview.referenceNow.format("YYYY-MM-DD"),
    allSessions: overview.allSessions.map((session) => ({
      id: session.id,
      sectionJwId: session.sectionJwId,
      sectionCode: session.sectionCode,
      badge: session.badge,
      courseName: session.courseName,
      date: session.date,
      dateKey: calendarDateKey(session.date),
      weekIndex: session.weekIndex ?? null,
      startTime: session.startTime,
      endTime: session.endTime,
      location: session.location,
      teacherDisplay: session.teacherDisplay,
    })),
    allExams: overview.allExams.map((exam) => ({
      id: exam.id,
      courseName: exam.courseName,
      date: exam.date,
      dateKey: calendarDateKey(exam.date),
      startTime: exam.startTime,
      endTime: exam.endTime,
      examMode: exam.examMode,
      examType: exam.examType,
      rooms: exam.rooms,
    })),
    semesterHomeworks: overview.semesterHomeworks.map((homework) => ({
      ...workspaceHomeworkItem(homework),
      description: homework.description?.content ?? null,
      dateKey: calendarDateKey(homework.submissionDueAt),
    })),
    semesterTodos: overview.semesterTodos.map((todo) => ({
      ...todo,
      dateKey: calendarDateKey(todo.dueAt),
    })),
    calendarSemesterPicker: overview.calendarSemesterPicker,
  };
  const calendar: typeof calendarEvents &
    Partial<{
      activeCalendarSemesterId: number | null;
      activeCalendarSemesterName: string | null;
      courseNamesBySection: OverviewData["courseNamesBySection"];
      calendarSemesterNavList: OverviewData["calendarSemesterNavList"];
      calendarSemesterPicker: OverviewData["calendarSemesterPicker"];
      defaultCalendarSemesterId: number | null;
      semesterEnd: string | null;
      semesterStart: string | null;
      semesterWeeks: string[][];
    }> =
    overview.calendarMode === "preview"
      ? calendarEvents
      : {
          ...calendarEvents,
          courseNamesBySection: overview.courseNamesBySection,
          semesterStart: overview.semesterStart?.format("YYYY-MM-DD") ?? null,
          semesterEnd: overview.semesterEnd?.format("YYYY-MM-DD") ?? null,
          semesterWeeks: overview.semesterWeeks.map((week) =>
            week.map((day) => day.format("YYYY-MM-DD")),
          ),
          calendarSemesterNavList: overview.calendarSemesterNavList,
          activeCalendarSemesterId: overview.activeCalendarSemesterId,
          defaultCalendarSemesterId: overview.defaultCalendarSemesterId,
          activeCalendarSemesterName: overview.activeCalendarSemesterName,
        };

  return {
    user: overview.user,
    currentTermName: overview.currentTermName,
    hasAnySelection: overview.hasAnySelection,
    hasCurrentTermSelection: overview.hasCurrentTermSelection,
    todaySessions: overview.todaySessions,
    tomorrowSessions: overview.tomorrowSessions,
    dueToday: overview.dueToday.map(workspaceHomeworkItem),
    dueWithin3Days: overview.dueWithin3Days.map(workspaceHomeworkItem),
    pendingHomeworks: Array.from(homeworkItems.values()).map(
      workspaceHomeworkItem,
    ),
    calendar,
    overviewLinks: overview.overviewLinks,
  };
}
