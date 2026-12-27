import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getBusCalendarNextRoute } from "@/lib/api/routes/bus";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getBusCalendarNextRoute);

/**
 * Read upcoming shuttles with actual operating periods and trip notes.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
