import { postCalendarSubscriptionBatchRoute } from "@/lib/api/routes/calendar-subscriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Batch update calendar section subscriptions.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postCalendarSubscriptionBatchRoute),
);
