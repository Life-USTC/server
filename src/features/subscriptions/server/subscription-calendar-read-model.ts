import { currentSemesterDateKey } from "@/features/catalog/lib/current-semester";
import { toSectionCompactDto } from "@/features/catalog/server/academic-summary-dto-mappers";
import { type AppLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  buildCalendarFeedPath,
  SECTION_SUBSCRIPTION_NOTE,
} from "./subscription-read-model-shared";
import { readCalendarMemberships } from "./subscription-section-page";

async function calendarSubscription(
  userId: string,
  locale: AppLocale,
  today?: string,
) {
  const result = await readCalendarMemberships(userId, today);
  if (!result) return null;
  const { sections, ...counts } = result;
  return {
    ...counts,
    userId,
    sections: sections.map(({ section, kind }) => ({
      ...toSectionCompactDto(section, locale),
      kind,
    })),
    note: SECTION_SUBSCRIPTION_NOTE,
  };
}

export async function getUserCalendarSubscription(
  userId: string,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const result = await calendarSubscription(userId, locale);
  if (!result) return null;
  return { userId, sections: result.sections, note: result.note };
}

export async function getUserCalendarSubscriptionPreview(
  userId: string,
  locale: AppLocale,
) {
  const result = await calendarSubscription(
    userId,
    locale,
    currentSemesterDateKey(new Date()),
  );
  if (!result) return null;
  const { sections, ...summary } = result;
  return { ...summary, currentSemesterSections: sections };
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
