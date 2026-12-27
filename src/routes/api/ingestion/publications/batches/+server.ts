import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { postPublicationIngestionBatchRoute } from "@/lib/api/routes/publication-ingestion-routes";

/**
 * Ingest a crawler publication batch.
 */
export const POST = observedSvelteRoute(postPublicationIngestionBatchRoute);
