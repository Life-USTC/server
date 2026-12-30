import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getPublicationSourcesRoute } from "@/lib/api/routes/publication-public-routes";
import type { RequestHandler } from "./$types";

/**
 * List registered publication sources grouped by organization level.
 */
export const GET: RequestHandler = observedSvelteRoute(
  getPublicationSourcesRoute,
);
