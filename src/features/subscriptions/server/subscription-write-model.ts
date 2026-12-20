import { scheduleInvalidateUserCalendarExportCache } from "@/features/calendar/server/calendar-export-invalidation";
import type { AppLocale } from "@/i18n/config";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { prisma, withUserDbContext } from "@/lib/db/prisma";
import { recordFavoriteChange } from "@/lib/metrics/account-activity-producer";
import { getUserCalendarSubscription } from "./subscription-calendar-read-model";
import { uniqueSectionIds } from "./subscription-section-id-helpers";
import {
  resolveCalendarSubscriptionSections,
  subscriptionCodeMatches,
  uniqueSubscriptionCodes,
} from "./subscription-section-resolver";

async function getSectionIdByJwId(
  jwId: number,
  options: { includeRetired?: boolean } = {},
) {
  const section = await prisma.section.findFirst({
    where: {
      jwId,
      ...(!options.includeRetired ? { retiredAt: null } : {}),
    },
    select: { id: true },
  });
  return section?.id ?? null;
}

export async function hasUserSubscribedSectionByJwId(
  userId: string,
  jwId: number,
) {
  const existingSubscription = await withUserDbContext(userId, (tx) =>
    tx.userSectionSubscription.findFirst({
      where: {
        userId,
        section: { jwId },
      },
      select: { sectionId: true },
    }),
  );
  return existingSubscription != null;
}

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

export async function subscribeUserToSectionByJwId(
  userId: string,
  sectionJwId: number,
  locale = DEFAULT_LOCALE,
) {
  const sectionId = await getSectionIdByJwId(sectionJwId);
  if (sectionId === null) {
    return null;
  }

  const mutation = await changeSectionSubscriptions(userId, [sectionId], "add");
  if (!mutation?.acceptedIds.includes(sectionId)) {
    return null;
  }

  return getUserCalendarSubscription(userId, locale);
}

export async function unsubscribeUserFromSectionByJwId(
  userId: string,
  sectionJwId: number,
  locale = DEFAULT_LOCALE,
) {
  const sectionId = await getSectionIdByJwId(sectionJwId, {
    includeRetired: true,
  });
  if (sectionId === null) {
    return null;
  }

  const state = await removeUserSectionSubscriptions(userId, [sectionId]);
  if (!state) {
    return null;
  }

  return getUserCalendarSubscription(userId, locale);
}

export async function setUserSectionSubscriptionByJwId(input: {
  sectionJwId: number;
  subscribed: boolean;
  userId: string;
}) {
  const sectionId = await getSectionIdByJwId(input.sectionJwId, {
    includeRetired: !input.subscribed,
  });
  if (sectionId === null) return null;

  const change = await changeSectionSubscriptions(
    input.userId,
    [sectionId],
    input.subscribed ? "add" : "remove",
  );
  if (!change?.acceptedIds.includes(sectionId)) return null;
  return { sectionJwId: input.sectionJwId, subscribed: input.subscribed };
}
