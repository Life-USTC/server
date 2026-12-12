import { getPublicationImageArchiveListRoute } from "@/lib/api/routes/publication-image-archive-routes";
import { svelteRequestHandler } from "@/lib/api/svelte-route";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * List the current public publication images and archive status.
 * @params publicationImageArchiveQuerySchema
 * @ingestionSecret X-Publication-Ingestion-Secret
 * @response publicationImageArchiveListResponseSchema
 * @response 400:openApiErrorSchema
 * @response 401:openApiErrorSchema
 * @response 503:openApiErrorSchema
 */
export const GET = svelteRequestHandler(
  observedApiRoute(getPublicationImageArchiveListRoute),
);
