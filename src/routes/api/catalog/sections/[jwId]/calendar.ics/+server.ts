import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getSectionCalendarRoute } from "@/lib/api/routes/calendars";
import type { RequestHandler } from "./$types";

/**
 * Generate section calendar.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  (_request, params) => getSectionCalendarRoute({ jwId: params.jwId }),
);
