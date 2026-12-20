import {
  Prisma,
  type Section,
  type UserSectionSubscription,
} from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import type { SubscriptionKind } from "../lib/subscription-kind";

/** Server-only membership data from the current request's actor read. */
export type UserSubscriptionKindsSnapshot = {
  readonly userId: string;
  readonly kinds: ReadonlyMap<number, SubscriptionKind>;
};

export function subscriptionKindsSnapshot(
  userId: string,
  rows: readonly Pick<UserSectionSubscription, "sectionId" | "kind">[],
): UserSubscriptionKindsSnapshot {
  return {
    userId,
    kinds: new Map(rows.map(({ sectionId, kind }) => [sectionId, kind])),
  };
}

type SubscribedSection = Pick<Section, "id" | "semesterId"> & {
  active: boolean;
  kind: SubscriptionKind;
};

export type UserMemberships = UserSubscriptionKindsSnapshot & {
  readonly sections: readonly SubscribedSection[];
};

export function userMemberships(
  userId: string,
  sections: readonly SubscribedSection[],
): UserMemberships {
  return {
    userId,
    sections,
    kinds: new Map(sections.map(({ id, kind }) => [id, kind])),
  };
}

/** Read roles and section lifecycle together in the caller's RLS context. */
export function userMembershipsSql(userId: string) {
  return Prisma.sql`
    SELECT section.id, section."semesterId", section."retiredAt" IS NULL AS active, subscription.kind::text AS kind
    FROM "UserSectionSubscription" AS subscription
    JOIN "Section" AS section ON section.id = subscription."sectionId"
    WHERE subscription."userId" = ${userId}
  `;
}

// Meeting and exam reads exclude retired sections. Membership history
// and homework pages deliberately retain them.
export function activeSubscribedSectionsSql(
  userId: string,
  semesterId?: number,
) {
  return Prisma.sql`
    SELECT id FROM (${userMembershipsSql(userId)}) membership
    WHERE active ${semesterId === undefined ? Prisma.empty : Prisma.sql`AND "semesterId"=${semesterId}`}
  `;
}

export async function getUserMemberships(
  userId: string,
  snapshot?: UserMemberships,
) {
  if (snapshot?.userId === userId) return snapshot;
  const sections = await withUserDbContext(userId, (tx) =>
    tx.$queryRaw<SubscribedSection[]>(userMembershipsSql(userId)),
  );
  return userMemberships(userId, sections);
}

export type SubscriptionScopeOptions = {
  sectionIds?: readonly number[];
  subscriptionKinds?: UserSubscriptionKindsSnapshot;
};

/** Requested IDs can narrow the viewer's memberships, never expand them. */
export async function resolveSubscriptionScope(
  userId: string,
  { sectionIds, subscriptionKinds }: SubscriptionScopeOptions,
) {
  const snapshot =
    subscriptionKinds?.userId === userId
      ? subscriptionKinds
      : await getUserSubscriptionKinds(userId);
  return {
    sectionIds: sectionIds?.filter((id) => snapshot.kinds.has(id)) ?? [
      ...snapshot.kinds.keys(),
    ],
    subscriptionKinds: snapshot,
  };
}

export async function getUserSubscriptionKinds(userId: string) {
  const rows = await withUserDbContext(userId, (tx) =>
    tx.userSectionSubscription.findMany({
      where: { userId },
      select: { sectionId: true, kind: true },
    }),
  );
  return subscriptionKindsSnapshot(userId, rows);
}
