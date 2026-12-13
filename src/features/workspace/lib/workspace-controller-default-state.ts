import type { CalendarView } from "@/features/workspace/lib/calendar";
import type { HomeworkItem } from "@/features/workspace/lib/workspace-controller-types";

export function createWorkspaceControllerDefaultState() {
  return {
    calendarDay: "",
    calendarMonth: "",
    calendarSemesterId: null as number | null,
    calendarView: "semester" as CalendarView,
    calendarWeekStart: "",
    createHomeworkAdvancedOpen: false,
    createHomeworkError: "",
    createHomeworkPublishedAt: "",
    createHomeworkSectionId: "",
    createHomeworkSubmissionDueAt: "",
    createHomeworkSubmissionStartAt: "",
    homeworkActionError: "",
    homeworkSavingById: {} as Record<string, boolean>,
    isCreatingHomework: false,
    selectedHomework: null as HomeworkItem | null,
    showCreateHomework: false,
  };
}

export type WorkspaceControllerState = ReturnType<
  typeof createWorkspaceControllerDefaultState
>;
