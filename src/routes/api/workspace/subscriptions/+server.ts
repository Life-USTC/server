import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import {
  deleteCalendarSubscriptionsRoute,
  patchCalendarSubscriptionsRoute,
} from "@/lib/api/routes/calendar-subscriptions";

/**
 * Append section subscriptions.
 */
export const PATCH = observedSvelteRoute(patchCalendarSubscriptionsRoute);

export const DELETE = observedSvelteRoute(deleteCalendarSubscriptionsRoute);
