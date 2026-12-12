import { postCalendarSubscriptionQueryRoute } from "@/lib/api/routes/calendar-subscriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Query sections for calendar subscription changes.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postCalendarSubscriptionQueryRoute),
);
