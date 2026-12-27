import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getBusRoutesSearchRoute } from "@/lib/api/routes/bus";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getBusRoutesSearchRoute);

/**
 * Search shuttle bus route variants.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
