import {
  activityHref,
  entryActivityId,
} from "@/features/activities/lib/activity";
import type { CampusPeriod } from "@/features/agent/lib/timeline";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import type { WorkspaceTimelineItem } from "./workspace-agenda";

export type CalendarWatch = CampusPeriod & {
  occurrence: string;
  publicationId: string;
  publicationType?: "news" | "notice" | null;
  title: string;
  kind: string;
  youngId?: string | null;
  locations: string[];
  approvedAt: Date;
};

export function watchedItemHref({
  kind,
  occurrence,
  youngId = null,
  publicationId,
  publicationType,
}: Pick<
  CalendarWatch,
  "kind" | "occurrence" | "youngId" | "publicationId" | "publicationType"
>) {
  const id =
    kind === "activity" ? entryActivityId({ occurrence, youngId }) : null;
  return id
    ? activityHref(id)
    : publicationDetailHref(
        publicationId,
        undefined,
        publicationType ?? undefined,
      );
}

// The calendar marks the due date, not each day the application form is open.
// A day-only end is stored as the *following* midnight in Shanghai.
export function calendarPeriod(row: CampusPeriod & { kind: string }) {
  if (row.kind === "deadline") {
    if (!row.endsAt) return null;
    return {
      start: row.endDay ? new Date(+row.endsAt - 86400000) : row.endsAt,
      allDay: row.endDay,
      end: null,
    };
  }
  if (!row.startsAt) return null;
  const end = row.endsAt && row.endsAt > row.startsAt ? row.endsAt : null;
  return { start: row.startsAt, allDay: row.startDay, end };
}

export function campusWatchesByDay(
  rows: readonly CalendarWatch[],
  days: readonly string[],
  copy: Pick<AppPageCopy["inbox"]["watches"], "kind" | "allDay">,
) {
  const result = new Map(
    days.map((day) => [day, [] as WorkspaceTimelineItem[]]),
  );
  for (const row of rows) {
    const period = calendarPeriod(row);
    if (!period) continue;
    const { start, end, allDay } = period;
    const first = formatShanghaiDate(start);
    const last = end ? formatShanghaiDate(new Date(+end - 1)) : first;
    const label = copy.kind[row.kind as keyof typeof copy.kind];
    const place = row.locations.join(" · ");
    const endDate = end && !row.endDay ? formatShanghaiDate(end) : null;
    for (const [day, events] of result) {
      if (day < first || day > last) continue;
      const from = first === day && !allDay ? formatShanghaiTime(start) : null;
      const to = end && endDate === day ? formatShanghaiTime(end) : null;
      events.push({
        key: `campus:${row.occurrence}`,
        model: row.kind === "activity" ? "activity" : "calendar",
        tone: row.kind === "service_change" ? "warning" : "info",
        title: row.title,
        label: row.title,
        typeLabel: label,
        badge: label,
        meta: [from, to].filter(Boolean).join("–") || copy.allDay,
        place,
        detail: place,
        sort: from ? Number(from.replace(":", "")) : -1,
        href: watchedItemHref(row),
      });
    }
  }
  return result;
}
