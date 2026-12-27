import { latestRead } from "#lib/browser/latest-read.svelte.js";
import {
  fetchPersonalCalendar,
  PersonalCalendarRequestError,
} from "./personal-calendar-client";

type Range = {
  activitiesOnly?: boolean;
  ownerId: string;
  locale: string;
  from: string;
  to: string;
};

export function personalCalendar(getRange: () => Range | null) {
  // Keep the dependencies scalar. Picking another day in the same month
  // can rebuild the input object without changing the range.
  const { ownerId, locale, from, to, activitiesOnly }: Partial<Range> =
    $derived(getRange() ?? {});
  let attempt = $state(0);
  const result = latestRead(
    () =>
      ownerId && locale && from && to
        ? { ownerId, locale, from, to, activitiesOnly, attempt }
        : null,
    async (range, signal) => {
      try {
        return await fetchPersonalCalendar(
          range.from,
          range.to,
          signal,
          range.activitiesOnly,
        );
      } catch (error) {
        if (
          error instanceof PersonalCalendarRequestError &&
          error.status === 401
        )
          return "signin" as const;
        throw error;
      }
    },
  );
  const items = $derived(Array.isArray(result.value) ? result.value : []);
  const activities = $derived(
    items.filter((item) => item.type === "young_event"),
  );

  return {
    get status(): "loading" | "failed" | "ready" {
      if (result.value === undefined) return "loading";
      return Array.isArray(result.value) ? "ready" : "failed";
    },
    get needsSignIn() {
      return result.value === "signin";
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
