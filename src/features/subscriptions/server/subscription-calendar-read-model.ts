import { currentSemesterDateKey } from "@/features/catalog/lib/current-semester";
import { sectionCompactInclude } from "@/features/catalog/server/academic-query-includes";
import { toSectionCompactDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import type { Prisma } from "@/generated/prisma/client";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { withUserDbContext } from "@/lib/db/prisma";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  buildCalendarFeedPath,
  SECTION_SUBSCRIPTION_NOTE,
} from "./subscription-read-model-shared";

const calendarSectionOrder = [
  { section: { semester: { jwId: "desc" } } },
  { section: { code: "asc" } },
  { section: { jwId: "asc" } },
] satisfies Prisma.UserSectionSubscriptionOrderByWithRelationInput[];

export async function getUserSectionSubscriptionStatusForSection(
  userId: string,
  sectionJwId: number,
) {
  const user = await withUserDbContext(userId, (tx) =>
    tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        sectionSubscriptions: {
          where: { section: { jwId: sectionJwId } },
          select: { sectionId: true, kind: true },
          take: 1,
        },
      },
    }),
  );
  if (!user) return null;

  return {
    userId: user.id,
    isSubscribed: user.sectionSubscriptions.length > 0,
    kind: user.sectionSubscriptions[0]?.kind ?? null,
  };
}

export async function getUserCalendarSubscription(
  userId: string,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const user = await withUserDbContext(userId, (tx) =>
    tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        sectionSubscriptions: {
          include: {
            section: {
              include: sectionCompactInclude,
            },
          },
          orderBy: calendarSectionOrder,
        },
      },
    }),
  );

  if (!user) return null;

  return {
    userId: user.id,
    sections: user.sectionSubscriptions.map((row) => ({
      ...toSectionCompactDto(row.section, locale),
      kind: row.kind,
    })),
    note: SECTION_SUBSCRIPTION_NOTE,
  };
}

export async function getUserCalendarSubscriptionPreview(
  userId: string,
  locale: AppLocale,
) {
  const today = new Date(currentSemesterDateKey(new Date()));
  // Keep subscriptions without known term bounds visible in the calendar summary.
  const currentSection = {
    section: {
      OR: [
        { semester: null },
        {
          semester: {
            AND: [
              { OR: [{ startDate: null }, { startDate: { lte: today } }] },
              { OR: [{ endDate: null }, { endDate: { gte: today } }] },
            ],
          },
        },
      ],
    },
  } satisfies Prisma.UserSectionSubscriptionWhereInput;
  const [user, currentSemesterSectionCount] = await withUserDbContext(
    userId,
    (tx) =>
      Promise.all([
        tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            _count: { select: { sectionSubscriptions: true } },
            sectionSubscriptions: {
              where: currentSection,
              include: { section: { include: sectionCompactInclude } },
              orderBy: calendarSectionOrder,
              take: 5,
            },
          },
        }),
        tx.userSectionSubscription.count({
          where: { userId, ...currentSection },
        }),
      ]),
  );
  if (!user) return null;
  return {
    userId: user.id,
    sectionCount: user._count.sectionSubscriptions,
    currentSemesterSectionCount,
    currentSemesterSections: user.sectionSubscriptions.map((row) => ({
      ...toSectionCompactDto(row.section, locale),
      kind: row.kind,
    })),
    note: SECTION_SUBSCRIPTION_NOTE,
  };
}

export async function getCalendarSubscriptionUrl(
  userId: string,
  calendarFeedToken?: string | null,
) {
  try {
    // Callers must explicitly prove a recent session before passing the token.
    // Undefined means the secret is intentionally hidden, not "load it here".
    if (calendarFeedToken === undefined) return null;
    return await buildCalendarFeedPath(userId, calendarFeedToken);
  } catch (error) {
    // Token minting can fail on missing column grants; empty subscription SSR
    // should still render instead of 500ing the whole workspace tab.
    logAppEvent(
      "warn",
      "calendar.subscription-url.failed",
      {
        event: "calendar.subscription-url.failed",
        source: "subscriptions",
      },
      error,
    );
    return null;
  }
}
