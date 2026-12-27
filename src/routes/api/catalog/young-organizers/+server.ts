import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getYoungOrganizersRoute } from "@/lib/api/routes/young-event-routes";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getYoungOrganizersRoute);

/**
 * List normalized Young organizers and their active, upcoming, and historical
 * event groups.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
