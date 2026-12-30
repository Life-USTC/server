import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getBusRoute } from "@/lib/api/routes/bus";
import type { RequestHandler } from "./$types";

const ordinaryGET = observedSvelteRoute(getBusRoute);

/**
 * Query shuttle buses.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
