import { postPublicationIngestionBatchRoute } from "@/lib/api/routes/publication-ingestion-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Ingest a crawler publication batch.
 */
export const POST = svelteRequestHandler(
  observedApiRoute(postPublicationIngestionBatchRoute),
);
