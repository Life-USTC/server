import { Prisma } from "@/generated/prisma/client";
import type { SubscriptionScopeOptions } from "./subscription-memberships";

export type HomeworkFilters = {
  completed?: boolean;
  dueAtFrom?: Date;
  dueAtTo?: Date;
  now?: Date;
  semesterId?: number;
};

// A standalone request reads its own subscriptions under RLS. A composite
// workspace read already resolved the viewer's roles, sometimes for a subset
// of sections. Reuse that exact scope even if another request edits a role.
function homeworkSectionsSql(userId: string, scope: SubscriptionScopeOptions) {
  const snapshot = scope.subscriptionKinds;
  if (snapshot?.userId === userId) {
    const allowed = scope.sectionIds && new Set(scope.sectionIds);
    const rows = [...snapshot.kinds].filter(
      ([id]) => !allowed || allowed.has(id),
    );
    return Prisma.sql`
      SELECT * FROM unnest(
        ${rows.map(([id]) => id)}::integer[],
        ${rows.map(([, kind]) => kind)}::text[]
      ) AS s("sectionId",kind)
    `;
  }
  return Prisma.sql`
    SELECT "sectionId",kind FROM "UserSectionSubscription" WHERE "userId"=${userId}
    ${scope.sectionIds ? Prisma.sql`AND "sectionId"=ANY(${[...scope.sectionIds]}::integer[])` : Prisma.empty}
  `;
}

export const homeworkOrder = Prisma.sql`p."submissionDueAt", p."createdAt" DESC, p.id`;

export function subscribedHomeworksSql(
  userId: string,
  {
    completed,
    dueAtFrom,
    dueAtTo,
    now = new Date(),
    semesterId,
  }: HomeworkFilters,
  scope: SubscriptionScopeOptions = {},
) {
  const lowerBound = dueAtFrom
    ? Prisma.sql`AND h."submissionDueAt" >= ${dueAtFrom.toISOString()}::timestamp`
    : Prisma.empty;
  const upperBound = dueAtTo
    ? Prisma.sql`AND h."submissionDueAt" <= ${dueAtTo.toISOString()}::timestamp`
    : Prisma.empty;

  const semester =
    semesterId === undefined
      ? Prisma.empty
      : Prisma.sql`
    AND EXISTS (
      SELECT 1 FROM "Section" s
      WHERE s.id = sub."sectionId" AND s."semesterId" = ${semesterId}
    )`;
  // Reuse the agenda's owner, teaching assistant and deadline rules only
  // for pending work. History also includes completed and overdue items.
  const source =
    completed === false
      ? Prisma.sql`JOIN LATERAL public.pending_section_homeworks(
        sub."sectionId", sub.kind::public."SubscriptionKind", ${now.toISOString()}::timestamptz
      ) h ON true`
      : Prisma.sql`JOIN "Homework" h ON h."sectionId" = sub."sectionId" AND h."deletedAt" IS NULL`;
  const completion = completed
    ? Prisma.sql`AND EXISTS (
        SELECT FROM "HomeworkCompletion" c
        WHERE c."homeworkId"=h.id AND c."userId"=${userId}
      )`
    : Prisma.empty;
  return Prisma.sql`
    SELECT h.id, h."submissionDueAt", h."createdAt", sub."sectionId", sub.kind::text AS "subscriptionKind"
    FROM (${homeworkSectionsSql(userId, scope)}) sub
    ${source}
    WHERE true ${lowerBound} ${upperBound} ${semester} ${completion}
  `;
}
