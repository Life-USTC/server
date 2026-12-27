import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { getPublicPublicationObjectRoute } from "@/lib/api/routes/publication-public-routes";
import type { RequestHandler } from "./$types";

const ordinaryGET: RequestHandler = observedSvelteRouteWithParams(
  getPublicPublicationObjectRoute,
);

/**
 * Read a verified object linked to a public publication revision.
 */
export const GET: RequestHandler = (event) => ordinaryGET(event);
