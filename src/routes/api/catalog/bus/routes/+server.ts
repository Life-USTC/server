import { getBusRoutesSearchRoute } from "@/lib/api/routes/bus";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

const ordinaryGET = svelteRequestHandler(
  observedApiRoute(getBusRoutesSearchRoute),
);

/**
 * Search shuttle bus route variants.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
