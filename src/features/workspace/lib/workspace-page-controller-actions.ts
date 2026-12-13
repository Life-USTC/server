import { createWorkspaceCalendarActions } from "@/features/workspace/lib/workspace-controller-calendar-actions";
import { createWorkspaceCalendarDisplayActions } from "@/features/workspace/lib/workspace-controller-calendar-display-actions";
import type {
  CalendarData,
  WorkspaceRootCopy,
} from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { goto } from "$app/navigation";

import type { WorkspaceControllerState } from "./workspace-controller-default-state";

export function createWorkspacePageControllerActions(input: {
  state: WorkspaceControllerState;
  getCalendarData: () => CalendarData | null;
  getCopy: () => WorkspaceRootCopy;
}) {
  const { state } = input;
  function set<K extends keyof WorkspaceControllerState>(key: K) {
    return (value: WorkspaceControllerState[K]) => {
      state[key] = value;
    };
  }
  const getTodosCopy = () => input.getCopy().todos;
  const getSectionCopy = () => input.getCopy().sectionDetail;
  const getCommonCopy = () => input.getCopy().common;

  const calendarDisplay = createWorkspaceCalendarDisplayActions({
    getCommonCourseLabel: () => getCommonCopy().courses,
    getExamTypeLabels: getSectionCopy,
    getEventLabels: () => ({
      exam: input.getCopy().CalendarEventCard.exam,
      homework: input.getCopy().CalendarEventCard.homework,
      noCompletionRequired: input.getCopy().homeworks.noCompletionRequired,
      todo: input.getCopy().CalendarEventCard.todo,
    }),
    getTodoPriorityLabel: (priority) => getTodosCopy().priority[priority],
    getWeekNumberTemplate: () => getSectionCopy().weekNumber,
    tabHref: workspaceTabHref,
  });

  const calendar = createWorkspaceCalendarActions({
    getCalendarData: input.getCalendarData,
    getCalendarDay: () => state.calendarDay,
    getCalendarMonth: () => state.calendarMonth,
    getCalendarSemesterId: () => state.calendarSemesterId,
    getCalendarView: () => state.calendarView,
    getCalendarWeekStart: () => state.calendarWeekStart,
    navigateUrl: (href) => {
      void goto(href, { reset: false, replaceState: true });
    },
    replaceUrl: (href) => {
      const current = new URL(window.location.href);
      const next = new URL(href, current);
      for (const key of ["calendarSemester"]) {
        const value = current.searchParams.get(key);
        if (value && !next.searchParams.has(key))
          next.searchParams.set(key, value);
      }
      window.history.replaceState(window.history.state, "", next);
    },
    setCalendarDay: set("calendarDay"),
    setCalendarMonth: set("calendarMonth"),
    setCalendarSemesterId: set("calendarSemesterId"),
    setCalendarView: set("calendarView"),
    setCalendarWeekStart: set("calendarWeekStart"),
    tabHref: workspaceTabHref,
  });

  return {
    ...calendarDisplay,
    ...calendar,
  };
}
