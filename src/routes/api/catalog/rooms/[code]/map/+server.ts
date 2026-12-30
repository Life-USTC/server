import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getRoomMapRoute } from "@/lib/api/routes/room-map-route";
import type { RequestHandler } from "./$types";
/**
 * Look up a room's highlighted map or an available building overview.
 */
export const GET: RequestHandler =
  observedSvelteRouteWithParams(getRoomMapRoute);
