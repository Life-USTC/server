import {
  deleteCalendarSubscriptionsRoute,
  patchCalendarSubscriptionsRoute,
} from "@/lib/api/routes/calendar-subscriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Append section subscriptions.
 */
export const PATCH = svelteRequestHandler(
  observedApiRoute(patchCalendarSubscriptionsRoute),
);

/**
 * Remove section subscriptions.
 */
export const DELETE = svelteRequestHandler(
  observedApiRoute(deleteCalendarSubscriptionsRoute),
);
