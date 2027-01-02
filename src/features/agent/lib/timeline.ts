import {
  formatShanghaiDate,
  formatShanghaiTime,
  nextShanghaiMidnightMs,
} from "@/lib/time/shanghai-format";

export const kinds = ["activity", "service_change", "deadline"] as const;
export type CampusKind = (typeof kinds)[number];
export const views = ["upcoming", "changes", "archive", "all"] as const;
export type CampusView = (typeof views)[number];
const updatesPath = "/notices/updates";
export type CampusPeriod = {
  startsAt: Date | null;
  endsAt: Date | null;
  startDay: boolean;
  endDay: boolean;
};
type Timed = CampusPeriod & { change: string };
export type ItemState = ReturnType<typeof itemState>;

export function itemBoundary(item: CampusPeriod) {
  if (item.endsAt) return +item.endsAt;
  // An undated end does not imply the event lasts exactly one hour.
  return item.startsAt ? nextShanghaiMidnightMs(item.startsAt) : null;
}

export function itemState(item: Timed, now: Date) {
  if (item.change === "cancelled" || item.change === "resolved")
    return item.change;
  const end = itemBoundary(item);
  if (end === null) return "undated";
  if (end <= +now) return item.endsAt ? "ended" : "past";
  if (item.startsAt && item.startsAt > now) return "upcoming";
  if (item.startsAt && item.endsAt) return "active";
  return item.endsAt ? "due" : "today";
}

export type CampusEntry = CampusPeriod & {
  occurrence: string;
  publicationId: string;
  title: string;
  kind: CampusKind;
  change: "announcement" | "update" | "cancelled" | "resolved";
  state: ItemState;
  audiences: string[];
  locations: string[];
  tags: string[];
  source: string;
  publishedAt: Date | null;
  evidence: string;
  imageId: string | null;
  action: string | null;
  youngId: string | null;
  youngEvent?: {
    name: string;
    startAt: Date | null;
    endAt: Date | null;
    location: string | null;
    imageUrl: string | null;
    applyEndAt?: Date | null;
    requiresSignup?: boolean | null;
  } | null;
};
export type Brief = {
  revisionId: string;
  summary: string;
  intent: string;
  tags: string[];
  highlights: string[];
  items: CampusEntry[];
};
// Keep one complete, verbatim quote when the same passage was selected
// as both an article highlight and evidence for one or more items.
export function sourceExcerpts(
  highlights: string[],
  items: { evidence: string }[],
) {
  const evidence = [...new Set(items.map((item) => item.evidence))];
  // Never merge two different item statements, even if one contains the
  // other. A qualifier in the longer passage can change its meaning.
  return [
    ...evidence,
    ...[...new Set(highlights)].filter(
      (quote) => !evidence.some((text) => text.includes(quote)),
    ),
  ];
}

export function isClosed(state: ItemState | undefined) {
  return state === "cancelled" || state === "resolved";
}

export function isPast(state: ItemState | undefined) {
  return state === "ended" || state === "past";
}

export function activeDeadline(item: Pick<CampusEntry, "kind" | "state">) {
  return item.kind === "deadline" && item.state === "active";
}

export type TimelineFilters = {
  query: string;
  kind: CampusKind | "all";
  view: CampusView;
  page: number;
};

export function timelineHref(filters: Partial<TimelineFilters> = {}) {
  const params = new URLSearchParams();
  if (filters.query) params.set("query", filters.query);
  if (filters.kind && filters.kind !== "all") params.set("kind", filters.kind);
  if (filters.view && filters.view !== "upcoming")
    params.set("view", filters.view);
  if (filters.page && filters.page > 1)
    params.set("page", String(filters.page));
  return params.size ? `${updatesPath}?${params}` : updatesPath;
}
export function periodText(
  item: CampusPeriod,
  labels: { until: string; unknown: string; from: string },
) {
  const { startsAt, startDay, endDay } = item;
  const last = item.endsAt ? new Date(+item.endsAt - (endDay ? 1 : 0)) : null;
  const stamp = (d: Date, day: boolean) =>
    day
      ? formatShanghaiDate(d)
      : `${formatShanghaiDate(d)} ${formatShanghaiTime(d)}`;
  if (!startsAt)
    return last ? `${labels.until} ${stamp(last, endDay)}` : labels.unknown;
  const first = stamp(startsAt, startDay);
  if (!last) return `${labels.from} ${first}`;
  const same = formatShanghaiDate(startsAt) === formatShanghaiDate(last);
  if (same && startDay && endDay) return first;
  const end =
    same && !endDay && !startDay
      ? formatShanghaiTime(last)
      : stamp(last, endDay);
  return `${first} – ${end}`;
}
