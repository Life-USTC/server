import type { CatalogLinkDirectoryGroup } from "@/features/catalog-links/lib/catalog-link-directory";
import { isHomeworkPendingForViewer } from "@/features/homeworks/lib/homework-completion-state";
import { referenceDate } from "./overview-dates";
import { workspaceExamRows } from "./workspace-controller-display";
import { isSignedWorkspaceData } from "./workspace-controller-type-guards";
import type {
  CalendarData,
  CatalogLinkItem,
  ExamRow,
  HomeworkItem,
  SignedWorkspaceData,
  TodoItem,
  WorkspacePageData,
} from "./workspace-controller-types";
import { groupCatalogLinks } from "./workspace-link-ui";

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
  catalogLinkGroupLabels: Record<CatalogLinkDirectoryGroup, string>;
  data: WorkspacePageData;
  dateFallback: string;
  linkSearchQuery: string;
  notAvailable: string;
  currentCatalogLinkItems: CatalogLinkItem[];
  currentTodoItems: TodoItem[];
}) {
  const signedData = isSignedWorkspaceData(input.data) ? input.data : null;
  const homeworkItems = signedData?.homeworks
    ? signedData.homeworks.homeworkSummaries
    : [];
  const todoItems: TodoItem[] = signedData?.todos ? input.currentTodoItems : [];
  const examRows: ExamRow[] = signedData?.subscriptions
    ? workspaceExamRows(signedData.subscriptions, signedData.referenceNow, {
        dateFallback: input.dateFallback,
        notAvailable: input.notAvailable,
      })
    : [];
  const catalogLinkItems = signedData?.links
    ? input.currentCatalogLinkItems
    : [];

  return {
    calendarData: (signedData?.overview?.calendar ??
      null) as CalendarData | null,
    catalogLinkItems,
    examRows,
    homeworkItems,
    signedData,
    signedLinkGroups: signedData?.links
      ? groupCatalogLinks(
          catalogLinkItems,
          input.linkSearchQuery,
          input.catalogLinkGroupLabels,
        )
      : [],
    todoItems,
  };
}
