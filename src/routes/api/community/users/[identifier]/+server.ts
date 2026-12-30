import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getCommunityUserRoute } from "@/lib/api/routes/public-user-profile";
import type { RequestHandler } from "./$types";

/**
 * Get one public community user.
 */
export const GET: RequestHandler = observedSvelteRouteWithParams(
  (_request, params) => getCommunityUserRoute(params.identifier),
);
