import { homeworkCapabilities } from "@/features/homeworks/lib/homework-capabilities";
import type { WorkspaceNavTabId } from "@/features/workspace/lib/workspace-nav";
import { serializeWorkspaceOverview } from "@/features/workspace/server/workspace-overview-serialization";
import {
  loadSignedWorkspaceTabData,
  timeWorkspaceStage,
} from "@/features/workspace/server/workspace-page-tab-data";
import {
  countWorkspaceStageQuery,
  createWorkspaceStageCounter,
  markWorkspaceStageCountsUnknown,
} from "@/features/workspace/server/workspace-stage-analytics";
import type { AppLocale } from "@/i18n/config";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { toShanghaiIsoString } from "@/lib/time/serialize-date-output";

export async function loadSignedWorkspacePageData(input: {
  calendarSemesterId: number | undefined;
  locale: AppLocale;
  overviewWeek: string | null;
  revealCalendarFeed?: boolean;
  requestId: string | undefined;
  tab: WorkspaceNavTabId;
  userId: string;
}) {
  // Read the shell identity and subscription scope in its own short RLS
  // transaction. The tab read models below deliberately own their RLS
  // contexts so their fixed fan-out can use separate pool connections.
  const workspaceModule = await import(
    "@/features/workspace/server/workspace-overview-data"
  );
  const userContextCounter = createWorkspaceStageCounter({
    dbContext: "rls",
    dbLabel: "app",
  });
  const { context, capabilities } = await timeWorkspaceStage(
    "user_context",
    {
      requestId: input.requestId,
      tab: input.tab,
    },
    async () => {
      const [context, viewer] = await Promise.all([
        workspaceModule.getWorkspaceUserContext(input.userId, {
          stageCounter: userContextCounter,
          includeCalendarFeed: input.revealCalendarFeed,
        }),
        input.tab === "homeworks"
          ? getViewerContext({
              userId: input.userId,
              instrumentation: {
                onQuery: () => countWorkspaceStageQuery(userContextCounter),
              },
            })
          : undefined,
      ]);
      return {
        context,
        capabilities: viewer ? homeworkCapabilities(viewer) : undefined,
      };
    },
    userContextCounter,
  );

  if (!context) {
    return {
      locale: input.locale,
      signedIn: true,
      userMissing: true,
    };
  }

  const tabCounter = createWorkspaceStageCounter({
    dbContext: "mixed",
    dbLabel: "app",
  });
  markWorkspaceStageCountsUnknown(tabCounter);
  const [
    {
      calendarSubscriptionUrl,
      homeworks,
      navStats,
      overview,
      subscriptions,
      todos,
    },
    calendarWatches,
  ] = await Promise.all([
    timeWorkspaceStage(
      "tab",
      {
        requestId: input.requestId,
        subscribedSectionCount: context.memberships.sections.length,
        tab: input.tab,
      },
      () =>
        loadSignedWorkspaceTabData({
          calendarSemesterId: input.calendarSemesterId,
          context,
          locale: input.locale,
          overviewWeek: input.overviewWeek,
          requestId: input.requestId,
          tab: input.tab,
        }),
      tabCounter,
    ),
    input.tab === "calendar"
      ? import("./campus-watches").then(({ watchedCalendar }) =>
          watchedCalendar(input.userId),
        )
      : undefined,
  ]);

  return {
    calendarWatches,
    homeworkCapabilities: capabilities,
    locale: input.locale,
    referenceNow: toShanghaiIsoString(new Date()),
    signedIn: true,
    overviewWeek: input.overviewWeek,
    navStats,
    subscribedSectionCount: context.memberships.sections.length,
    overview: overview ? serializeWorkspaceOverview(overview) : null,
    homeworks,
    subscriptions,
    calendarSubscriptionUrl,
    todos,
  };
}
