import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getBusNextDeparturesRoute } from "@/lib/api/routes/bus";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getBusNextDeparturesRoute);

/**
 * Get next shuttle bus departures for an origin and destination campus.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
