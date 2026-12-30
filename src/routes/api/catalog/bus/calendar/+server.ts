import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getBusCalendarRoute } from "@/lib/api/routes/bus";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getBusCalendarRoute);

/**
 * Read the annotated shuttle calendar.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
