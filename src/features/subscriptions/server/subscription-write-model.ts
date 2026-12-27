import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { recordFavoriteChange } from "@/lib/metrics/favorite-change";
import { getUserCalendarSubscription } from "./subscription-calendar-read-model";
import { uniqueSectionIds } from "./subscription-section-id-helpers";
import {
  resolveCalendarSubscriptionSections,
  subscriptionCodeMatches,
  uniqueSubscriptionCodes,
} from "./subscription-section-resolver";

type MembershipChange = {
  acceptedIds: number[];
  changedIds: number[];
};

async function changeSectionSubscriptions(
  userId: string,
  sectionIds: readonly number[],
  action: "add" | "remove",
) {
  const change = await withUserDbContext(userId, async (tx) => {
    const [result] = await tx.$queryRaw<MembershipChange[]>`
      SELECT accepted_ids AS "acceptedIds", changed_ids AS "changedIds"
      FROM public.change_section_subscriptions(${sectionIds}::integer[], ${action === "add"}::boolean)
    `;
    if (result)
      recordFavoriteChange("section", action, result.changedIds.length);
    return result;
  });
  if (!change) return null;
  scheduleInvalidateUserCalendarExportCache(userId);
  return change;
}

type ResolvedCalendarSubscriptionSections = NonNullable<
  Awaited<ReturnType<typeof resolveCalendarSubscriptionSections>>
>;

function filterResolvedCalendarSubscriptionSections(
  resolved: ResolvedCalendarSubscriptionSections,
  acceptedSectionIds: readonly number[],
  requestedCodes: readonly string[] = [],
): ResolvedCalendarSubscriptionSections {
  const acceptedSectionIdSet = new Set(acceptedSectionIds);
  const sections = resolved.sections.filter((section) =>
    acceptedSectionIdSet.has(section.id),
  );
  return {
    ...resolved,
    ...subscriptionCodeMatches(
      uniqueSubscriptionCodes(requestedCodes),
      sections,
    ),
    sections,
    total: sections.length,
  };
}

export async function appendUserSectionSubscriptions({
  locale = DEFAULT_LOCALE,
  sectionIds,
  userId,
}: {
  locale?: AppLocale;
  sectionIds: readonly number[];
  userId: string;
}) {
  const mutation = await changeSectionSubscriptions(userId, sectionIds, "add");
  if (!mutation) {
    return null;
  }

  return {
    addedCount: mutation.changedIds.length,
    alreadySubscribedCount:
      mutation.acceptedIds.length - mutation.changedIds.length,
    subscription: await getUserCalendarSubscription(userId, locale),
  };
}

export async function importUserSectionSubscriptionsByCodes({
  codes,
  locale = DEFAULT_LOCALE,
  semesterId,
  userId,
}: {
  codes: string[];
  locale?: AppLocale;
  semesterId?: number;
  userId: string;
}) {
  const matches = await resolveCalendarSubscriptionSections({
    codes,
    locale,
    semesterId,
  });
  if (!matches) {
    return null;
  }

  const mutation = await changeSectionSubscriptions(
    userId,
    matches.sections.map((section) => section.id),
    "add",
  );
  if (!mutation) {
    return null;
  }
  const acceptedMatches = filterResolvedCalendarSubscriptionSections(
    matches,
    mutation.acceptedIds,
    codes,
  );
  const addedSectionIdSet = new Set(mutation.changedIds);
  const addedSections = acceptedMatches.sections.filter((section) =>
    addedSectionIdSet.has(section.id),
  );
  const alreadySubscribedSections = acceptedMatches.sections.filter(
    (section) => !addedSectionIdSet.has(section.id),
  );

  return {
    matches: acceptedMatches,
    addedSections,
    alreadySubscribedSections,
    subscription: await getUserCalendarSubscription(userId, locale),
  };
}

export async function batchUpdateUserSectionSubscriptions({
  action,
  codes,
  locale = DEFAULT_LOCALE,
  sectionIds,
  semesterId,
  userId,
}: {
  action: "add" | "remove";
  codes?: readonly string[];
  locale?: AppLocale;
  sectionIds?: readonly number[];
  semesterId?: number;
  userId: string;
}) {
  const resolved = await resolveCalendarSubscriptionSections({
    codes,
    includeRetired: action === "remove",
    locale,
    sectionIds,
    semesterId,
  });
  if (!resolved) {
    return null;
  }

  const change = await changeSectionSubscriptions(
    userId,
    resolved.sections.map(({ id }) => id),
    action,
  );
  if (!change) return null;
  const responseResolved =
    action === "add"
      ? filterResolvedCalendarSubscriptionSections(
          resolved,
          change.acceptedIds,
          codes ?? [],
        )
      : resolved;
  const accepted = new Set(change.acceptedIds);
  const requestedSectionIds = uniqueSectionIds(sectionIds ?? []);
  return {
    ...responseResolved,
    matchedSectionIds: requestedSectionIds.filter((id) => accepted.has(id)),
    unmatchedSectionIds: requestedSectionIds.filter((id) => !accepted.has(id)),
    action,
    addedCount: action === "add" ? change.changedIds.length : 0,
    removedCount: action === "remove" ? change.changedIds.length : 0,
    unchangedCount: change.acceptedIds.length - change.changedIds.length,
    subscription: await getUserCalendarSubscription(userId, locale),
  };
}

export async function removeUserSectionSubscriptions(
  userId: string,
  sectionIds: readonly number[],
) {
  return (await changeSectionSubscriptions(userId, sectionIds, "remove"))
    ? true
    : null;
}

export async function setUserSectionSubscriptionByJwId(input: {
  sectionJwId: number;
  subscribed: boolean;
  userId: string;
}) {
  const section = await prisma.section.findFirst({
    where: {
      jwId: input.sectionJwId,
      ...(input.subscribed ? { retiredAt: null } : {}),
    },
    select: { id: true },
  });
  if (!section) return null;
  const sectionId = section.id;

  const change = await changeSectionSubscriptions(
    input.userId,
    [sectionId],
    input.subscribed ? "add" : "remove",
  );
  if (!change?.acceptedIds.includes(sectionId)) return null;
  return {
    sectionJwId: input.sectionJwId,
    subscribed: input.subscribed,
    changed: change.changedIds.includes(sectionId),
  };
}
