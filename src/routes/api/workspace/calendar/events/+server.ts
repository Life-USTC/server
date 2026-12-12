import { getPersonalCalendarRoute } from "@/lib/api/routes/young-workspace-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";
/**
 * List complete personal calendar events by date range, with explicit pagination.
 */
export const GET: RequestHandler = (event) =>
  svelteRequestHandler(observedApiRoute(getPersonalCalendarRoute))(event);
