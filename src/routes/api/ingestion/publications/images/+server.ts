import { observedSvelteRoute } from "@/lib/api/observed-svelte-route";
import { getPublicationImageArchiveListRoute } from "@/lib/api/routes/publication-image-archive-routes";

/**
 * List the current public publication images and archive status.
 * @params publicationImageArchiveQuerySchema
 * @ingestionSecret X-Publication-Ingestion-Secret
 * @response publicationImageArchiveListResponseSchema
 * @response 400:openApiErrorSchema
 * @response 401:openApiErrorSchema
 * @response 503:openApiErrorSchema
 */
export const GET = observedSvelteRoute(getPublicationImageArchiveListRoute);
