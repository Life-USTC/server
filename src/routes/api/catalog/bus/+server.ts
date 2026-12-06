import { getBusRoute } from "@/lib/api/routes/bus";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(observedApiRoute(getBusRoute));

/**
 * Query shuttle buses.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
