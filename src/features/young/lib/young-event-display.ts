import { formatCampusDate } from "@/lib/time/campus-date";
import {
  createShanghaiDateTimeFormatter,
  toShanghaiDateTimeLocalValue,
} from "@/lib/time/shanghai-format";
import { campusRange } from "@/shared/lib/campus-range";
import { youngSeriesWithoutSignupWindow } from "./young-event-category";

export function youngLegacyOrganizerLabel(event: {
  organizer: string | null;
  sponsor: string | null;
  upstreamOrganizerIds: string[];
}) {
  if (!event.upstreamOrganizerIds.length && event.organizer === event.sponsor)
    return null;
  return event.organizer;
}

const WEB_URL_MENTION =
  /(?:^|[\s"'‘’“”<>[(=:,;：，。！？；、（【《「『])(https?:\/\/[^\s"'‘’“”<>()[\]，！？：；、（）【】《》「」『』]+)/giu;

export function youngMentionsUnionTicketing(content: string | null): boolean {
  for (const [, candidate] of (content ?? "").matchAll(WEB_URL_MENTION)) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate.replace(/[.,!?;。．｡]+$/u, ""));
      if (
        url.hostname === "ghticket.ustc.edu.cn" &&
        !url.username &&
        !url.password
      ) {
        return true;
      }
    } catch {
      // Keep scanning after malformed URL mentions.
    }
  }
  return false;
}

export function youngDateTime(value: string | null | undefined): string | null {
  if (!value) return null;
  return toShanghaiDateTimeLocalValue(value).replace("T", " ") || null;
}

export function youngClockTime(
  value: string | null | undefined,
): string | null {
  const time = youngDateTime(value)?.split(" ")[1];
  return time ? time.slice(0, 5) : null;
}

export function youngListDayLabel(
  dateKey: string,
  locale: string,
  unknownLabel: string,
) {
  if (!dateKey) return unknownLabel;
  const date = new Date(`${dateKey}T12:00:00+08:00`);
  if (Number.isNaN(date.getTime())) return unknownLabel;
  return createShanghaiDateTimeFormatter(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

export function groupYoungEventsByStartDate<
  T extends { startAt: string | null },
>(
  events: readonly T[],
  date: (event: T) => string | null = (event) => event.startAt,
) {
  // Keep the query's priority and stable ties as additional pages arrive.
  const groups = new Map<string, T[]>();
  for (const event of events) {
    const key = youngDateTime(date(event))?.split(" ")[0] ?? "";
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  }
  return Array.from(groups, ([key, events]) => ({ key, events }));
}

export function youngTimestamp(value: string | null, locale: string) {
  const clock = youngClockTime(value);
  if (!value || !clock) return null;
  return (
    formatCampusDate(value, "", locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }) +
    " " +
    clock
  );
}

export function youngDateRange(
  start: string | null,
  end: string | null,
  copy: { startsAt: string; endsAt: string },
  locale?: string,
): string | null {
  const from = youngDateTime(start);
  const to = youngDateTime(end);
  if (from && to) {
    if (locale) return campusRange(from, to, locale);
    const [fromDate, fromTime] = from.split(" ");
    const [toDate, toTime] = to.split(" ");
    if (fromDate && fromDate === toDate && fromTime && toTime) {
      return `${fromDate} ${fromTime.slice(0, 5)}–${toTime.slice(0, 5)}`;
    }
    return `${from} – ${to}`;
  }
  if (from)
    return copy.startsAt.replace(
      "{value}",
      locale ? (youngTimestamp(start, locale) ?? from) : from,
    );
  if (to)
    return copy.endsAt.replace(
      "{value}",
      locale ? (youngTimestamp(end, locale) ?? to) : to,
    );
  return null;
}

/** Unknown occupancy must never look like zero registrations. */
export function youngEventCapacity(
  event: {
    category: string | null;
    applyStartAt: string | null;
    applyEndAt: string | null;
    appliedCount: number | null;
    capacity: number | null;
  },
  unknown: string,
) {
  const { appliedCount, capacity } = event;
  if (capacity != null) return `${appliedCount ?? unknown} / ${capacity}`;
  if (appliedCount === 0 && youngSeriesWithoutSignupWindow(event)) return null;
  return appliedCount == null ? null : String(appliedCount);
}

/** Ended rows must not claim a time is “to be announced”. */
export function youngListTimeLabel(
  startAt: string | null | undefined,
  isActive: boolean,
  copy: { unknownTime: string; unknownValue: string },
): string {
  return (
    youngClockTime(startAt) ?? (isActive ? copy.unknownTime : copy.unknownValue)
  );
}
