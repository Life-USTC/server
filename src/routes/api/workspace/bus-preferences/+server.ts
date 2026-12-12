import {
  getBusPreferencesRoute,
  postBusPreferencesRoute,
} from "@/lib/api/routes/bus";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Get bus preferences.
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getBusPreferencesRoute),
);
/**
 * Update bus preferences.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postBusPreferencesRoute),
);
