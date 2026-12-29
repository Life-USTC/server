import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { youngCategories, youngWebCategory } from "./young-event-category";

export type YoungEventsView = "single" | "long-term" | "series";

type EventRow = {
  startAt: string | null;
  endAt: string | null;
  category?: string | null;
  categoryCode?: string | null;
  seriesParentYoungId?: string | null;
  endDay?: boolean;
  activityId?: string;
};

export function youngEventSpansDays(event: EventRow) {
  if (!event.startAt || !event.endAt) return false;
  const end = event.endDay
    ? new Date(Date.parse(event.endAt) - 1)
    : new Date(event.endAt);
  return (
    formatShanghaiDate(new Date(event.startAt)) !== formatShanghaiDate(end)
  );
}

export function matchesYoungEventsView(event: EventRow, view: YoungEventsView) {
  const isNotice = Boolean(event.activityId);
  const spansDays = youngEventSpansDays(event);
  if (view === "long-term")
    return (
      spansDays &&
      (isNotice || youngWebCategory(event) === youngCategories.standalone)
    );
  if (view === "series") {
    const category = youngWebCategory(event);
    return (
      !isNotice &&
      (category === youngCategories.series ||
        category === youngCategories.session)
    );
  }
  return (
    !spansDays &&
    (isNotice || youngWebCategory(event) === youngCategories.standalone)
  );
}
