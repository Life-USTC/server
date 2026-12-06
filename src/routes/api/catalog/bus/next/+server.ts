import { getBusNextDeparturesRoute } from "@/lib/api/routes/bus";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(
  observedApiRoute(getBusNextDeparturesRoute),
);

/**
 * Get next shuttle bus departures for an origin and destination campus.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
