import { listSemesterOptions } from "@/features/catalog/server/academic-metadata-read-model";
import type { WorkspaceNavTabId } from "@/features/workspace/lib/workspace-nav";
import type { WorkspaceUserContext } from "@/features/workspace/server/workspace-user-context";
import type { AppLocale } from "@/i18n/config";
import { logAppEvent } from "@/lib/log/app-logger";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import {
  createWorkspaceStageCounter,
  recordWorkspaceStageAnalytics,
  type WorkspaceStage,
  type WorkspaceStageCounter,
} from "./workspace-stage-analytics";

const WORKSPACE_STAGES = new Set<WorkspaceStage>([
  "recent_session",
  "user_context",
  "nav_stats",
  "tab",
]);

function inactiveStage<T>(value: T) {
  return Promise.resolve(value);
}

export async function timeWorkspaceStage<T>(
  stage: string,
  input: {
    requestId: string | undefined;
    subscribedSectionCount?: number;
    tab: string;
  },
  work: () => Promise<T>,
  counter?: WorkspaceStageCounter,
) {
  const startMs = monotonicNowMs();
  let status: "error" | "ok" = "error";
  let stageError: unknown;
  try {
    const result = await work();
    status = "ok";
    return result;
  } catch (error) {
    stageError = error;
    throw error;
  } finally {
    logAppEvent(
      status === "ok" ? "info" : "warn",
      "workspace.load.stage",
      {
        event: "workspace.load.stage",
        ioObservedDurationMs: elapsedMs(startMs),
        requestId: input.requestId,
        source: "workspace",
        stage,
        status,
        subscribedSectionCount: input.subscribedSectionCount,
        tab: input.tab,
      },
      stageError,
    );
    if (WORKSPACE_STAGES.has(stage as WorkspaceStage)) {
      recordWorkspaceStageAnalytics({
        counter,
        details: {
          subscribedSectionCount: input.subscribedSectionCount,
        },
        durationMs: elapsedMs(startMs),
        outcome: status === "ok" ? "success" : "error",
        stage: stage as WorkspaceStage,
      });
    }
  }
}

export async function loadSignedWorkspaceTabData(input: {
  calendarSemesterId: number | undefined;
  context: WorkspaceUserContext;
  locale: AppLocale;
  overviewWeek?: string | null;
  referenceNow?: Date;
  requestId: string | undefined;
  tab: WorkspaceNavTabId;
}) {
  const userId = input.context.user.id;
  const [workspaceNav, workspaceTabs] = await Promise.all([
    import("./workspace-nav-stats"),
    import("@/features/workspace/server/workspace-tab-data"),
  ]);
  const stageContext = {
    requestId: input.requestId,
    subscribedSectionCount: input.context.memberships.sections.length,
    tab: input.tab,
  };
  const memberships = { subscriptionKinds: input.context.memberships };
  // Do not wrap the whole tab in one interactive transaction. Every read
  // model establishes its own user-scoped RLS context; keeping this
  // orchestrator context-free allows fixed Promise.all fan-out to use the
  // pool's bounded connections instead of queueing on one connection.
  const shouldLoadTodos = input.tab === "todos" || input.tab === "overview";
  const semestersPromise = timeWorkspaceStage("semesters", stageContext, () =>
    listSemesterOptions(),
  );
  const todosPromise = shouldLoadTodos
    ? timeWorkspaceStage("todos", stageContext, () =>
        workspaceTabs.getTodosTabData(
          userId,
          input.tab === "overview" ? "pending" : "all",
        ),
      )
    : null;
  const pendingTodosCountPromise = todosPromise?.then(
    (items) => items.filter((todo) => !todo.completed).length,
  );
  const navStatsCounter = createWorkspaceStageCounter({
    dbContext: "rls",
    dbLabel: "app",
  });
  const navStatsPromise = timeWorkspaceStage(
    "nav_stats",
    stageContext,
    async () =>
      workspaceNav.getWorkspaceNavStats(
        input.context.user,
        input.context.memberships,
        input.referenceNow,
        pendingTodosCountPromise,
        await semestersPromise,
        navStatsCounter,
      ),
  );
  const overviewPromise =
    input.tab === "overview" || input.tab === "calendar"
      ? timeWorkspaceStage("overview", stageContext, async () => {
          const [{ getWorkspaceOverviewData }, semesters] = await Promise.all([
            import("./workspace-overview-data"),
            semestersPromise,
          ]);
          return getWorkspaceOverviewData(userId, {
            calendarSemesterId: input.calendarSemesterId,
            overviewTodos: todosPromise,
            locale: input.locale,
            overviewWeek: input.overviewWeek,
            referenceNow: input.referenceNow,
            ...memberships,
            semesters,
          });
        })
      : inactiveStage(null);
  const homeworksPromise =
    input.tab === "homeworks"
      ? timeWorkspaceStage("homeworks", stageContext, () =>
          workspaceTabs.getHomeworksTabData(userId, input.locale, memberships),
        )
      : inactiveStage(null);
  const subscriptionsPromise =
    input.tab === "subscriptions" || input.tab === "exams"
      ? timeWorkspaceStage("subscriptions", stageContext, () =>
          workspaceTabs.getSubscriptionsTabData(userId, input.locale, {
            includeExams: input.tab === "exams",
            referenceNow: input.referenceNow,
            ...memberships,
            semesters: semestersPromise,
          }),
        )
      : inactiveStage(null);
  const calendarSubscriptionUrlPromise =
    input.context.calendarFeedToken === undefined
      ? inactiveStage(null)
      : timeWorkspaceStage("calendar-subscription", stageContext, () =>
          workspaceTabs.getCalendarSubscriptionUrl(
            userId,
            input.context.calendarFeedToken,
          ),
        );

  const [
    navStats,
    todos,
    overview,
    homeworks,
    subscriptions,
    calendarSubscriptionUrl,
  ] = await Promise.all([
    navStatsPromise,
    todosPromise,
    overviewPromise,
    homeworksPromise,
    subscriptionsPromise,
    calendarSubscriptionUrlPromise,
  ]);

  return {
    calendarSubscriptionUrl,
    homeworks,
    navStats,
    overview,
    subscriptions,
    todos,
  };
}
