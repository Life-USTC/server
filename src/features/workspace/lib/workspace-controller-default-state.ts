import type { CalendarView } from "@/features/workspace/lib/calendar";

export function createWorkspaceControllerDefaultState() {
  return {
    calendarDay: "",
    calendarMonth: "",
    calendarSemesterId: null as number | null,
    calendarView: "semester" as CalendarView,
    calendarWeekStart: "",
    showCreateHomework: false,
  };
}

export type WorkspaceControllerState = ReturnType<
  typeof createWorkspaceControllerDefaultState
>;
