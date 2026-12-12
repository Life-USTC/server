import { postCalendarSubscriptionImportCodesRoute } from "@/lib/api/routes/calendar-subscriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Import section subscriptions by section codes.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postCalendarSubscriptionImportCodesRoute),
);
