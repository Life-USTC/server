import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { putPublicationObjectRoute } from "@/lib/api/routes/publication-ingestion-routes";

/**
 * Stream and verify one content-addressed publication object through the
 * authenticated Worker R2 binding.
 */
export const PUT: RequestHandler = observedSvelteRouteWithParams(
  putPublicationObjectRoute,
);
