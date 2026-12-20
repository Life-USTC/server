import { TEACHING_ASSISTANT_SUBSCRIPTION_KIND } from "@/features/homeworks/lib/homework-completion-state";
import type { Prisma } from "@/generated/prisma/client";
import type { UserSubscriptionKindsSnapshot } from "./subscription-memberships";

type HomeworkListWhereInput = {
  completed?: boolean;
  dueAtFrom?: Date;
  dueAtTo?: Date;
  includeDeleted: boolean;
  incompleteOrHasDueDate?: boolean;
  now: Date;
  requireDueDate: boolean;
  sectionIds?: readonly number[];
  semesterId?: number;
  subscriptionKinds: UserSubscriptionKindsSnapshot;
};

export function buildSubscribedHomeworkWhere(input: HomeworkListWhereInput) {
  const { userId, kinds } = input.subscriptionKinds;
  const sectionIds = input.sectionIds
    ? input.sectionIds.filter((id) => kinds.has(id))
    : [...kinds.keys()];
  const where = {
    sectionId: { in: sectionIds },
    ...(input.semesterId === undefined
      ? {}
      : { section: { semesterId: input.semesterId } }),
    ...(input.includeDeleted ? {} : { deletedAt: null }),
    ...(input.incompleteOrHasDueDate
      ? {
          OR: [
            { homeworkCompletions: { none: { userId } } },
            { submissionDueAt: { not: null } },
          ],
        }
      : {}),
    ...(input.completed === undefined
      ? {}
      : input.completed
        ? { homeworkCompletions: { some: { userId } } }
        : { homeworkCompletions: { none: { userId } } }),
    ...(input.requireDueDate || input.dueAtFrom || input.dueAtTo
      ? {
          submissionDueAt: {
            ...(input.requireDueDate ? { not: null } : {}),
            ...(input.dueAtFrom ? { gte: input.dueAtFrom } : {}),
            ...(input.dueAtTo ? { lte: input.dueAtTo } : {}),
          },
        }
      : {}),
  } satisfies Prisma.HomeworkWhereInput;

  if (input.completed === false) {
    const teachingSections = sectionIds.filter(
      (id) => kinds.get(id) === TEACHING_ASSISTANT_SUBSCRIPTION_KIND,
    );
    if (!teachingSections.length) return where;
    return {
      ...where,
      AND: [
        {
          OR: [
            { sectionId: { notIn: teachingSections } },
            { submissionDueAt: null },
            { submissionDueAt: { gt: input.now } },
          ],
        },
      ],
    } satisfies Prisma.HomeworkWhereInput;
  }

  return where;
}

const SUBSCRIBED_HOMEWORK_ORDER_BY = [
  { submissionDueAt: "asc" },
  { createdAt: "desc" },
  { id: "asc" },
] satisfies Prisma.HomeworkOrderByWithRelationInput[];

export function orderHomeworksById<T extends { id: string }>(
  homeworks: T[],
  homeworkIds: readonly string[],
) {
  const homeworkById = new Map(
    homeworks.map((homework) => [homework.id, homework]),
  );
  return homeworkIds.flatMap((homeworkId) => {
    const homework = homeworkById.get(homeworkId);
    return homework ? [homework] : [];
  });
}

export function buildSubscribedHomeworkQuery(
  input: HomeworkListWhereInput & { limit?: number },
) {
  return {
    where: buildSubscribedHomeworkWhere(input),
    orderBy: SUBSCRIBED_HOMEWORK_ORDER_BY,
    ...(input.limit ? { take: input.limit } : {}),
  } satisfies Prisma.HomeworkFindManyArgs;
}
