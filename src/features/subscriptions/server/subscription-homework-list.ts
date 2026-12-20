import { attachHomeworkCompletionRequired } from "@/features/homeworks/lib/homework-completion-state";
import { attachHomeworkCompletionsForViewer } from "@/features/homeworks/server/homework-read-model";
import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { getPrisma, withUserDbContext } from "@/lib/db/prisma";
import { orderHomeworksById } from "./subscription-homework-query";
import {
  buildSubscribedHomeworkInclude,
  buildSubscribedHomeworkQuery,
  buildWorkspaceHomeworkSelect,
  type SubscribedHomeworkRecord,
} from "./subscription-homework-read-helpers";
import type { ListSubscribedHomeworksOptions } from "./subscription-homework-read-types";
import {
  resolveSubscriptionScope,
  type UserSubscriptionKindsSnapshot,
} from "./subscription-memberships";
import type { HomeworkWithSection } from "./subscription-workspace-types";

type SubscribedHomeworkIdsAndCompletions = {
  completions: Array<{ homeworkId: string; completedAt: Date }>;
  homeworkIds: string[];
};

type SubscribedHomeworkRlsSnapshot = SubscribedHomeworkIdsAndCompletions & {
  total: number;
};

async function fetchSubscribedHomeworkIdsAndCompletionsInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  query: ReturnType<typeof buildSubscribedHomeworkQuery>,
): Promise<SubscribedHomeworkIdsAndCompletions> {
  const scopedHomeworks = await tx.homework.findMany({
    ...query,
    select: { id: true },
  });
  const homeworkIds = scopedHomeworks.map((homework) => homework.id);
  if (homeworkIds.length === 0) {
    return { homeworkIds: [], completions: [] };
  }

  const completions = await tx.homeworkCompletion.findMany({
    where: {
      userId,
      homeworkId: { in: homeworkIds },
    },
    select: { homeworkId: true, completedAt: true },
  });
  return { homeworkIds, completions };
}

export async function fetchSubscribedHomeworkRlsSnapshot(
  tx: Prisma.TransactionClient,
  userId: string,
  query: ReturnType<typeof buildSubscribedHomeworkQuery>,
  includeItems: boolean,
): Promise<SubscribedHomeworkRlsSnapshot> {
  const total = await tx.homework.count({ where: query.where });
  if (!includeItems || total === 0)
    return { total, homeworkIds: [], completions: [] };
  const { homeworkIds, completions } =
    await fetchSubscribedHomeworkIdsAndCompletionsInTransaction(
      tx,
      userId,
      query,
    );
  return { total, homeworkIds, completions };
}

function applyHomeworkViewerState<T extends { id: string; sectionId: number }>(
  homeworks: T[],
  { completions, homeworkIds }: SubscribedHomeworkIdsAndCompletions,
  kinds: UserSubscriptionKindsSnapshot["kinds"],
) {
  const items = attachHomeworkCompletionsForViewer(homeworks, completions);
  return orderHomeworksById(
    attachHomeworkCompletionRequired(items, kinds),
    homeworkIds,
  );
}

export async function localizeSubscribedHomeworkWorkspaceItems(
  snapshot: SubscribedHomeworkIdsAndCompletions,
  locale: string,
  kinds: UserSubscriptionKindsSnapshot["kinds"],
): Promise<HomeworkWithSection[]> {
  const { homeworkIds } = snapshot;
  if (homeworkIds.length === 0) return [];

  const localizedPrisma = getPrisma(locale);
  const homeworks = await localizedPrisma.homework.findMany({
    where: { id: { in: homeworkIds } },
    select: buildWorkspaceHomeworkSelect(),
  });
  return applyHomeworkViewerState(homeworks, snapshot, kinds);
}

export async function listPendingHomeworkDeadlines(
  subscriptionKinds: UserSubscriptionKindsSnapshot,
  now: Date,
) {
  const { userId, kinds } = subscriptionKinds;
  if (!kinds.size) return [];
  const query = buildSubscribedHomeworkQuery({
    completed: false,
    includeDeleted: false,
    requireDueDate: false,
    subscriptionKinds,
    now,
  });
  return withUserDbContext(userId, (tx) =>
    tx.homework.findMany({
      ...query,
      select: {
        id: true,
        title: true,
        submissionDueAt: true,
        description: { select: { content: true } },
        sectionId: true,
        section: { select: { jwId: true, code: true } },
      },
    }),
  );
}

export async function listSubscribedHomeworks(
  userId: string,
  options: ListSubscribedHomeworksOptions & { shape: "workspace" },
): Promise<HomeworkWithSection[]>;
export async function listSubscribedHomeworks(
  userId: string,
  options?: ListSubscribedHomeworksOptions,
): Promise<SubscribedHomeworkRecord[]>;
export async function listSubscribedHomeworks(
  userId: string,
  {
    locale = DEFAULT_LOCALE,
    completed,
    includeDeleted = false,
    includeEditors = false,
    incompleteOrHasDueDate = false,
    limit,
    now = new Date(),
    dueAtFrom,
    dueAtTo,
    requireDueDate = false,
    sectionIds,
    semesterId,
    subscriptionKinds,
    shape = "full",
  }: ListSubscribedHomeworksOptions = {},
): Promise<HomeworkWithSection[] | SubscribedHomeworkRecord[]> {
  if (sectionIds?.length === 0) return [];
  const scope = await resolveSubscriptionScope(userId, {
    sectionIds,
    subscriptionKinds,
  });
  if (scope.sectionIds.length === 0) return [];
  const query = buildSubscribedHomeworkQuery({
    completed,
    dueAtFrom,
    dueAtTo,
    includeDeleted,
    incompleteOrHasDueDate,
    limit,
    now,
    requireDueDate,
    semesterId,
    sectionIds: scope.sectionIds,
    subscriptionKinds: scope.subscriptionKinds,
  });
  const snapshot = await withUserDbContext(userId, (tx) =>
    fetchSubscribedHomeworkIdsAndCompletionsInTransaction(tx, userId, query),
  );
  if (snapshot.homeworkIds.length === 0) return [];

  const kinds = scope.subscriptionKinds.kinds;
  if (shape === "workspace") {
    return localizeSubscribedHomeworkWorkspaceItems(snapshot, locale, kinds);
  }
  const homeworks = await getPrisma(locale).homework.findMany({
    where: { id: { in: snapshot.homeworkIds } },
    include: buildSubscribedHomeworkInclude(includeEditors),
  });
  return applyHomeworkViewerState(homeworks, snapshot, kinds);
}
