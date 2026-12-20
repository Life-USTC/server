import {
  getHomeworkCommentCounts,
  type HomeworkItemWithState,
  withHomeworkItemState,
} from "@/features/homeworks/server/homework-item-state";
import {
  fetchSubscribedHomeworkRlsSnapshot,
  localizeSubscribedHomeworkWorkspaceItems,
} from "@/features/subscriptions/server/subscription-homework-list";
import { buildSubscribedHomeworkQuery } from "@/features/subscriptions/server/subscription-homework-read-helpers";
import type { UserSubscriptionKindsSnapshot } from "@/features/subscriptions/server/subscription-memberships";
import {
  listTodaySubscribedSchedulesWithCount,
  listUpcomingSubscribedExamsWithCount,
} from "@/features/subscriptions/server/subscription-read-model";
import type { HomeworkWithSection } from "@/features/subscriptions/server/subscription-workspace-types";
import type { AppLocale } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import type { WorkspaceOverviewStage } from "@/lib/metrics/analytics-engine";

type OverviewSubscriptionReads = {
  counts: {
    pendingHomeworksCount: number;
    todaySchedulesCount: number;
    upcomingExamsCount: number;
    dueSoonHomeworksCount: number;
  };
  dueSoonHomeworks: HomeworkItemWithState<HomeworkWithSection>[];
  schedules: Awaited<
    ReturnType<typeof listTodaySubscribedSchedulesWithCount>
  >["items"];
  upcomingExams: Awaited<
    ReturnType<typeof listUpcomingSubscribedExamsWithCount>
  >["items"];
};

const emptySubscriptionReads: OverviewSubscriptionReads = {
  counts: {
    pendingHomeworksCount: 0,
    todaySchedulesCount: 0,
    upcomingExamsCount: 0,
    dueSoonHomeworksCount: 0,
  },
  dueSoonHomeworks: [],
  schedules: [],
  upcomingExams: [],
};

async function loadOverviewHomeworkRlsReads(input: {
  atTime: Date;
  homeworkWindowEnd: Date;
  includeSamples: boolean;
  limit: number;
  subscriptionKinds: UserSubscriptionKindsSnapshot;
}) {
  const { subscriptionKinds } = input;
  const { userId } = subscriptionKinds;
  const pending = {
    completed: false,
    includeDeleted: false,
    now: input.atTime,
    subscriptionKinds,
  };
  const dueSoonQuery = buildSubscribedHomeworkQuery({
    ...pending,
    dueAtFrom: input.atTime,
    dueAtTo: input.homeworkWindowEnd,
    limit: input.includeSamples ? input.limit : undefined,
    requireDueDate: true,
  });

  return withUserDbContext(userId, async (tx) => {
    const pendingHomeworksCount = await tx.homework.count({
      where: buildSubscribedHomeworkQuery({ ...pending, requireDueDate: false })
        .where,
    });
    const dueSoonRls = await fetchSubscribedHomeworkRlsSnapshot(
      tx,
      userId,
      dueSoonQuery,
      input.includeSamples,
    );
    // Keep the viewer-specific comment counts in this RLS transaction.
    const commentCounts = dueSoonRls.homeworkIds.length
      ? await getHomeworkCommentCounts(dueSoonRls.homeworkIds, userId)
      : undefined;
    return { dueSoonRls, pendingHomeworksCount, commentCounts };
  });
}

export async function loadOverviewSubscriptionReads(input: {
  atTime: Date;
  homeworkWindowEnd: Date;
  includeSamples?: boolean;
  limit: number;
  locale: AppLocale;
  runStage: <T>(
    stage: WorkspaceOverviewStage,
    work: () => Promise<T>,
  ) => Promise<T>;
  subscriptionKinds: UserSubscriptionKindsSnapshot;
  todayStart: Date;
  tomorrowStart: Date;
}): Promise<OverviewSubscriptionReads> {
  const {
    atTime,
    homeworkWindowEnd,
    includeSamples = true,
    limit,
    locale,
    runStage,
    subscriptionKinds,
    todayStart,
    tomorrowStart,
  } = input;
  const { userId, kinds } = subscriptionKinds;
  const sectionIds = [...kinds.keys()];

  if (sectionIds.length === 0) {
    return emptySubscriptionReads;
  }

  const schedulesOverviewPromise = listTodaySubscribedSchedulesWithCount(
    userId,
    {
      todayStart,
      tomorrowStart,
      includeItems: includeSamples,
      limit: includeSamples ? limit : undefined,
      locale,
      sectionIds,
    },
  );
  const examsOverviewPromise = listUpcomingSubscribedExamsWithCount(userId, {
    atTime,
    includeItems: includeSamples,
    limit: includeSamples ? limit : undefined,
    locale,
    sectionIds,
  });
  const homeworkRlsPromise = loadOverviewHomeworkRlsReads({
    atTime,
    homeworkWindowEnd,
    includeSamples,
    limit,
    subscriptionKinds,
  });

  if (!includeSamples) {
    const [homeworkRls, schedulesOverview, examsOverview] = await runStage(
      "counts",
      () =>
        Promise.all([
          homeworkRlsPromise,
          schedulesOverviewPromise,
          examsOverviewPromise,
        ]),
    );

    return {
      counts: {
        pendingHomeworksCount: homeworkRls.pendingHomeworksCount,
        todaySchedulesCount: schedulesOverview.total,
        upcomingExamsCount: examsOverview.total,
        dueSoonHomeworksCount: homeworkRls.dueSoonRls.total,
      },
      dueSoonHomeworks: [],
      schedules: [],
      upcomingExams: [],
    };
  }

  const dueSoonHomeworksRawPromise = homeworkRlsPromise.then((homeworkRls) => {
    if (homeworkRls.dueSoonRls.homeworkIds.length === 0) {
      return [];
    }
    return runStage("lists", () =>
      localizeSubscribedHomeworkWorkspaceItems(
        homeworkRls.dueSoonRls,
        locale,
        kinds,
      ),
    );
  });
  const dueSoonHomeworksPromise = Promise.all([
    dueSoonHomeworksRawPromise,
    homeworkRlsPromise,
  ]).then(([raw, homeworkRls]) =>
    runStage("item_state", () =>
      withHomeworkItemState(raw, userId, homeworkRls.commentCounts),
    ),
  );

  const [
    [homeworkRls, schedulesOverview, upcomingExamsOverview],
    dueSoonHomeworks,
  ] = await Promise.all([
    runStage("counts", () =>
      Promise.all([
        homeworkRlsPromise,
        schedulesOverviewPromise,
        examsOverviewPromise,
      ]),
    ),
    dueSoonHomeworksPromise,
  ]);

  return {
    counts: {
      pendingHomeworksCount: homeworkRls.pendingHomeworksCount,
      todaySchedulesCount: schedulesOverview.total,
      upcomingExamsCount: upcomingExamsOverview.total,
      dueSoonHomeworksCount: homeworkRls.dueSoonRls.total,
    },
    dueSoonHomeworks,
    schedules: schedulesOverview.items,
    upcomingExams: upcomingExamsOverview.items,
  };
}
