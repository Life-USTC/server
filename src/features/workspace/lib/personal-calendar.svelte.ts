import { latestRead } from "#lib/browser/latest-read.svelte.js";
import { fetchPersonalCalendar } from "@/features/calendar/lib/personal-calendar-client";

type Range = {
  ownerId: string;
  locale: string;
  from: string;
  to: string;
};

export function personalCalendar(getRange: () => Range | null) {
  // Keep the four dependencies scalar. Picking another day in the same month
  // can rebuild the input object without changing the range.
  const { ownerId, locale, from, to }: Partial<Range> = $derived(
    getRange() ?? {},
  );
  let attempt = $state(0);
  const result = latestRead(
    () =>
      ownerId && locale && from && to
        ? { ownerId, locale, from, to, attempt }
        : null,
    (range, signal) => fetchPersonalCalendar(range.from, range.to, signal),
  );
  const items = $derived(result.value ?? []);
  const activities = $derived(
    items.filter((item) => item.type === "young_event"),
  );

  return {
    get status(): "loading" | "failed" | "ready" {
      if (result.value === undefined) return "loading";
      return result.value === null ? "failed" : "ready";
    },
    get items() {
      return items;
    },
    get activities() {
      return activities;
    },
    retry() {
      attempt++;
    },
  };
}
