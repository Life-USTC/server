import type { WorkspaceTimelineItem } from "@/features/workspace/lib/workspace-agenda";
import type {
  SignedWorkspaceData,
  WorkspaceCalendarPreviewData,
} from "@/features/workspace/lib/workspace-controller-types";

export type OverviewTimelineItem = WorkspaceTimelineItem;

export type OverviewSignedData = SignedWorkspaceData & {
  overviewWeek?: string | null;
  referenceNow?: Date | string | null;
  overview?:
    | (NonNullable<SignedWorkspaceData["overview"]> & {
        calendar?:
          | (WorkspaceCalendarPreviewData & {
              referenceDate?: string | null;
            })
          | null;
      })
    | null;
};
