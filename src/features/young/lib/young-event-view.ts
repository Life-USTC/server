import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { youngCategories, youngWebCategory } from "./young-event-category";

export type YoungEventsView = "single" | "long-term" | "series";

type EventRow = {
  startAt: Date | string | null;
  endAt: Date | string | null;
  category?: string | null;
  categoryCode?: string | null;
  seriesParentYoungId?: string | null;
  endDay?: boolean;
  activityId?: string;
};

const legacyLongTermCategory = "长期项目";

export function youngEventViewCategories(view: YoungEventsView): string[] {
  if (view === "series")
    return [youngCategories.series, youngCategories.session];
  if (view === "long-term")
    return [youngCategories.standalone, legacyLongTermCategory];
  return [youngCategories.standalone];
}

export function youngEventSpansDays(event: EventRow) {
  if (!event.startAt || !event.endAt) return false;
  const end = new Date(+new Date(event.endAt) - (event.endDay ? 1 : 0));
  return (
    formatShanghaiDate(new Date(event.startAt)) !== formatShanghaiDate(end)
  );
}

export function matchesYoungEventsView(event: EventRow, view: YoungEventsView) {
  const isNotice = Boolean(event.activityId);
  if (isNotice && view === "series") return false;
  if (
    !isNotice &&
    !youngEventViewCategories(view).includes(youngWebCategory(event))
  )
    return false;
  if (view === "series") return true;
  return youngEventSpansDays(event) === (view === "long-term");
}
