import { getYoungOrganizersRoute } from "@/lib/api/routes/young-event-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(
  observedApiRoute(getYoungOrganizersRoute),
);

/**
 * List normalized Young organizers and their active, upcoming, and historical
 * event groups.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
