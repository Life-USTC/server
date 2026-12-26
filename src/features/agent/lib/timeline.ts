import {
  formatShanghaiDate,
  formatShanghaiTime,
  nextShanghaiMidnightMs,
} from "@/lib/time/shanghai-format";

export const kinds = ["activity", "service_change", "deadline"] as const;
export type CampusKind = (typeof kinds)[number];
export const views = ["upcoming", "changes", "archive", "all"] as const;
export type CampusView = (typeof views)[number];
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
};
export type Brief = {
  revisionId: string;
  summary: string;
  intent: string;
  tags: string[];
  highlights: string[];
  items: CampusEntry[];
};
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
  return params.size ? `/news/campus?${params}` : "/news/campus";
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
