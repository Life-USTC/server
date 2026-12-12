import { getSectionsCalendarRoute } from "@/lib/api/routes/calendars";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Generate sections calendar.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getSectionsCalendarRoute),
);
