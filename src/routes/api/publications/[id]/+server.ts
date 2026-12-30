import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getPublicPublicationRoute } from "@/lib/api/routes/publication-public-routes";
import type { RequestHandler } from "./$types";

const ordinaryGET: RequestHandler = observedSvelteRouteWithParams(
  getPublicPublicationRoute,
);

/**
 * Get one public USTC news item or notice.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
