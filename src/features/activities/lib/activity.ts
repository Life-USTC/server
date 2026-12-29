import type { CampusPeriod, ItemState } from "@/features/agent/lib/timeline";

export type ActivityWindow = CampusPeriod & {
  title: string;
  action: string | null;
};

import type { EventPublication } from "@/features/agent/server/items";
import type { eventDestinations } from "@/features/campus-map/server/locations";
import type { YoungWebEventDetail } from "@/features/young/server/young-event-service";
import type { AppLocale } from "@/i18n/config";
import type { getMessages } from "@/i18n/messages.server";
import type { AppPageCopy } from "@/lib/shell/page-copy";

const noticePrefix = "notice-";

export function noticeActivityId(occurrence: string) {
  return noticePrefix + occurrence;
}

export function activityOccurrence(activityId: string) {
  if (!activityId.startsWith(noticePrefix)) return null;
  const occurrence = activityId.slice(noticePrefix.length);
  return /^[a-zA-Z0-9_-]{1,64}$/.test(occurrence) ? occurrence : null;
}

export function entryActivityId(item: {
  occurrence: string;
  youngId: string | null;
}) {
  if (item.youngId) return item.youngId;
  if (item.occurrence.startsWith("young:")) return null;
  return noticeActivityId(item.occurrence);
}

export function activityHref(activityId: string) {
  return `/activities/${encodeURIComponent(activityId)}`;
}

export type Activity = CampusPeriod & {
  activityId: string;
  title: string;
  locations: string[];
  publications: EventPublication[];
  state: ItemState;
  organizer: string | null;
  audiences: string[];
  action: string | null;
  summary: string | null;
  windows: ActivityWindow[];
} & (
    | {
        source: "young";
        youngId: string;
        hours: number | null;
        applyEndAt: string | null;
      }
    | { source: "notice"; occurrence: string }
  );

export interface ActivityDetailData {
  activity: Activity;
  locale: AppLocale;
  event: YoungWebEventDetail | null;
  locations?: ReturnType<typeof eventDestinations>["entries"];
  campusUpdates: ReturnType<typeof getMessages>["campusUpdates"];
  copy: Pick<AppPageCopy, "youngEvents">;
}
