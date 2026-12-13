import { isHomeworkPendingForViewer } from "@/features/homeworks/lib/homework-completion-state";
import { referenceDate } from "./overview-dates";
import { isSignedWorkspaceData } from "./workspace-controller-type-guards";
import type {
  CalendarData,
  HomeworkItem,
  SignedWorkspaceData,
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

export function buildWorkspaceControllerDerivedState(data: WorkspacePageData) {
  const signedData = isSignedWorkspaceData(data) ? data : null;
  const homeworkItems = signedData?.homeworks
    ? signedData.homeworks.homeworkSummaries
    : [];
  return {
    calendarData: (signedData?.overview?.calendar ??
      null) as CalendarData | null,
    homeworkItems,
    signedData,
  };
}
