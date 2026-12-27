import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getYoungEventsRoute } from "@/lib/api/routes/young-event-routes";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getYoungEventsRoute);

/**
 * List second-classroom (Young) signup events.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
