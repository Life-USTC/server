import { postPublicationObjectPlanRoute } from "@/lib/api/routes/publication-ingestion-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Plan content-addressed publication object uploads.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postPublicationObjectPlanRoute),
);
