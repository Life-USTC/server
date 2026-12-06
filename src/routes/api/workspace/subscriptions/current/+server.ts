import { getCurrentCalendarSubscriptionRoute } from "@/lib/api/routes/calendar-subscriptions";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get section subscriptions.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getCurrentCalendarSubscriptionRoute))(
    event,
  );
