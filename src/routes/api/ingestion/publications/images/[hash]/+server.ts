import type { RequestHandler } from "@sveltejs/kit";
import { archivePublicationImageRoute } from "@/lib/api/routes/publication-image-archive-routes";
import { observedApiRoute } from "@/lib/log/api-observability";

/**
 * Archive crawler-verified raster bytes (Content-Length, Content-Type and
 * X-Content-SHA256 required) for a current public publication image.
 * @pathParams publicationImagePathParamsSchema
 * @ingestionSecret X-Publication-Ingestion-Secret
 * @response publicationImageArchiveResponseSchema
 * @response 400:publicationImageArchiveErrorSchema
 * @response 401:openApiErrorSchema
 * @response 404:openApiErrorSchema
 * @response 503:openApiErrorSchema
 */
export const PUT: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => archivePublicationImageRoute(request, params.hash))(
    request,
  );

/**
 * Fetch an eligible publication image from its validated origin and archive it.
 * @pathParams publicationImagePathParamsSchema
 * @ingestionSecret X-Publication-Ingestion-Secret
 * @response publicationImageArchiveResponseSchema
 * @response 400:openApiErrorSchema
 * @response 401:openApiErrorSchema
 * @response 404:openApiErrorSchema
 * @response 422:publicationImageArchiveErrorSchema
 * @response 429:publicationImageArchiveErrorSchema
 * @response 502:publicationImageArchiveErrorSchema
 * @response 503:openApiErrorSchema
 */
export const POST: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => archivePublicationImageRoute(request, params.hash))(
    request,
  );
