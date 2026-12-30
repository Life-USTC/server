import type { RequestHandler } from "@sveltejs/kit";
import { observedSvelteRouteWithParams } from "@/lib/api/observed-svelte-route";
import { archivePublicationImageRoute } from "@/lib/api/routes/publication-image-archive-routes";

/**
 * Archive a publication image while limiting upstream requests to the
 * hostname in X-Publication-Archive-Origin-Host.
 * @pathParams publicationImagePathParamsSchema
 * @ingestionSecret X-Publication-Ingestion-Secret
 * @response publicationImageArchiveResponseSchema
 * @response 400:openApiErrorSchema
 * @response 401:openApiErrorSchema
 * @response 404:openApiErrorSchema
 * @response 409:openApiErrorSchema
 * @response 422:publicationImageArchiveErrorSchema
 * @response 429:publicationImageArchiveErrorSchema
 * @response 502:publicationImageArchiveErrorSchema
 * @response 503:openApiErrorSchema
 */
export const POST: RequestHandler = observedSvelteRouteWithParams(
  (request, params) =>
    archivePublicationImageRoute(request, params.hash, { sameHostOnly: true }),
);
