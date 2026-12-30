import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getYoungEventImageRoute } from "@/lib/api/routes/young-event-routes";
import type { RequestHandler } from "./$types";

/**
 * Resolve any event ID to its current immutable poster representation.
 * Canonical resolver; legacy ordinary /{youngId}/image requests remain compatible.
 * The old /images/image URI retains its immutable inline-image meaning.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  getYoungEventImageRoute,
);
