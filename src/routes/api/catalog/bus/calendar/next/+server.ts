import { getBusCalendarNextRoute } from "@/lib/api/routes/bus";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(
  observedApiRoute(getBusCalendarNextRoute),
);

/**
 * Read upcoming shuttles with actual operating periods and trip notes.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
