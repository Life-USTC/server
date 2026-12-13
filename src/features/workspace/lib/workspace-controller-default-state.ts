import type { CalendarView } from "@/features/workspace/lib/calendar";
import type {
  HomeworkItem,
  TodoItem,
} from "@/features/workspace/lib/workspace-controller-types";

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
    createTodoError: "",
    editTodoError: "",
    editingTodo: null as TodoItem | null,
    homeworkActionError: "",
    homeworkSavingById: {} as Record<string, boolean>,
    isCreatingHomework: false,
    isCreatingTodo: false,
    isUpdatingTodo: false,
    selectedHomework: null as HomeworkItem | null,
    selectedTodo: null as TodoItem | null,
    showCreateHomework: false,
    showCreateTodo: false,
    todoActionError: "",
    todoSavingById: {} as Record<string, boolean>,
  };
}

export type WorkspaceControllerState = ReturnType<
  typeof createWorkspaceControllerDefaultState
>;
