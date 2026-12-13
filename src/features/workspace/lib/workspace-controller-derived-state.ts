import { isHomeworkPendingForViewer } from "@/features/homeworks/lib/homework-completion-state";
import { referenceDate } from "./overview-dates";
import { isSignedWorkspaceData } from "./workspace-controller-type-guards";
import type {
  CalendarData,
  HomeworkItem,
  SignedWorkspaceData,
  TodoItem,
  WorkspacePageData,
} from "./workspace-controller-types";

export function applyLocalHomeworkItemsToSignedData(
  signedData: SignedWorkspaceData | null,
  homeworkItems: HomeworkItem[],
) {
  if (!signedData?.homeworks) return signedData;

  return {
    ...signedData,
    homeworks: {
      ...signedData.homeworks,
      homeworkSummaries: homeworkItems,
    },
    navStats: {
      ...signedData.navStats,
      pendingHomeworksCount: homeworkItems.filter((item) =>
        isHomeworkPendingForViewer(
          item,
          referenceDate(signedData.referenceNow),
        ),
      ).length,
    },
  };
}

export function applyLocalTodoItemsToSignedData(
  signedData: SignedWorkspaceData | null,
  todoItems: TodoItem[],
) {
  if (!signedData?.todos) return signedData;

  return {
    ...signedData,
    todos: todoItems,
    navStats: {
      ...signedData.navStats,
      pendingTodosCount: todoItems.filter((todo) => !todo.completed).length,
    },
  };
}

export function buildWorkspaceControllerDerivedState(input: {
  data: WorkspacePageData;
  currentTodoItems: TodoItem[];
}) {
  const signedData = isSignedWorkspaceData(input.data) ? input.data : null;
  const homeworkItems = signedData?.homeworks
    ? signedData.homeworks.homeworkSummaries
    : [];
  const todoItems: TodoItem[] = signedData?.todos ? input.currentTodoItems : [];
  return {
    calendarData: (signedData?.overview?.calendar ??
      null) as CalendarData | null,
    homeworkItems,
    signedData,
    todoItems,
  };
}
