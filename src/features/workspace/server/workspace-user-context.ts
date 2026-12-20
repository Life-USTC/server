import {
  type UserMemberships,
  userMemberships,
} from "@/features/subscriptions/server/subscription-memberships";
import { withUserDbContext } from "@/lib/db/prisma";
import { getUserRlsTransactionClient } from "@/lib/db/rls-context";
import {
  countWorkspaceStageQuery,
  countWorkspaceStageTransaction,
  type WorkspaceStageCounter,
} from "./workspace-stage-analytics";

export type WorkspaceUserSummary = {
  id: string;
  name: string | null;
  username: string | null;
};

export type WorkspaceUserContext = {
  user: WorkspaceUserSummary;
  /** Undefined hides the link. Null means a recent session may create it. */
  calendarFeedToken?: string | null;
  memberships: UserMemberships;
};

export async function getWorkspaceUserContext(
  userId: string,
  {
    includeCalendarFeed = false,
    stageCounter,
  }: {
    includeCalendarFeed?: boolean;
    stageCounter?: WorkspaceStageCounter;
  } = {},
): Promise<WorkspaceUserContext | null> {
  countWorkspaceStageQuery(stageCounter);
  if (stageCounter && !getUserRlsTransactionClient()) {
    countWorkspaceStageTransaction(stageCounter);
  }
  const user = await withUserDbContext(userId, (tx) =>
    tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        username: true,
        calendarFeedToken: includeCalendarFeed,
        sectionSubscriptions: {
          select: {
            kind: true,
            section: {
              select: { id: true, retiredAt: true, semesterId: true },
            },
          },
        },
      },
    }),
  );

  if (!user) return null;

  return {
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
    },
    calendarFeedToken: includeCalendarFeed ? user.calendarFeedToken : undefined,
    memberships: userMemberships(
      user.id,
      user.sectionSubscriptions.map(({ section, kind }) => ({
        id: section.id,
        semesterId: section.semesterId,
        active: section.retiredAt === null,
        kind,
      })),
    ),
  };
}
