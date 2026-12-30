import {
  collapsePublicationListSearchParams,
  publicationIdPathParamsSchema,
  publicationImagePathParamsSchema,
  publicationObjectPathParamsSchema,
  publicationsQuerySchema,
} from "@/features/publications/lib/publication-read-request-schemas";
import {
  getPublicationImageResponse,
  PublicationImageOriginError,
  PublicationImageStorageUnavailableError,
} from "@/features/publications/server/publication-image-service";
import {
  getPublicPublicationById,
  getPublicPublicationObjectResponse,
  listPublications,
  PUBLICATION_READ_CACHE_HEADERS,
  PublicationReadStorageUnavailableError,
} from "@/features/publications/server/publication-public-read-service";
import { listPublicationSourceDirectory } from "@/features/publications/server/publication-source-directory-service";
import {
  handleRouteError,
  notFound,
  parseRouteInput,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import { prefersJsonVariant } from "@/lib/api/responses";
import {
  publicPublicationDetailSchema,
  publicPublicationSourceDirectoryResponseSchema,
  publicPublicationsResponseSchema,
  publicPublicationsWithTopicsSchema,
  publicPublicationWithTopicsSchema,
} from "@/lib/api/schemas/response-publication-read-schemas";
import { logAppEvent } from "@/lib/log/app-logger";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";

import { readPage, readRoute } from "./read-route";
import {
  imageFailure,
  imageOriginFailure,
  storageUnavailable,
} from "./read-route-media";

const PUBLICATION_LIST_PAGINATION = {
  defaultPage: 1,
  defaultPageSize: 20,
  maxPageSize: 50,
};

// Existing JSON clients use closed schemas. Only an explicit media type opts
// into the richer representation, never a browser's wildcard Accept header.
const TOPIC_JSON = "application/vnd.life-ustc.publications+json";
const jsonHeaders = { ...PUBLICATION_READ_CACHE_HEADERS, Vary: "Accept" };
const topicHeaders = {
  ...jsonHeaders,
  "Content-Type": `${TOPIC_JSON}; charset=utf-8`,
};

export async function getPublicationsRoute(request: Request) {
  // The Web directory submits repeated choices. Normalize them to the
  // documented comma-separated form before applying the shared schema.
  return readPage(
    collapsePublicationListSearchParams(new URL(request.url).searchParams),
    publicationsQuerySchema,
    {
      invalid: "Invalid publication query",
      failed: "Failed to fetch publications",
    },
    async ({ query, pagination }) => {
      const result = await listPublications({ filters: query, pagination });
      if (prefersJsonVariant(request, TOPIC_JSON)) {
        return schemaJsonResponse(publicPublicationsWithTopicsSchema, result, {
          headers: topicHeaders,
        });
      }
      return schemaJsonResponse(
        publicPublicationsResponseSchema,
        { ...result, data: result.data.map(({ topics: _, ...row }) => row) },
        { headers: jsonHeaders },
      );
    },
    PUBLICATION_LIST_PAGINATION,
  );
}

export function getPublicationSourcesRoute(request: Request) {
  return readRoute(request, "Failed to fetch publication sources", async () =>
    schemaJsonResponse(
      publicPublicationSourceDirectoryResponseSchema,
      await listPublicationSourceDirectory(),
      { headers: PUBLICATION_READ_CACHE_HEADERS },
    ),
  );
}

export async function getPublicPublicationRoute(
  request: Request,
  params: { id: string },
) {
  const parsed = parseRouteInput(
    params,
    publicationIdPathParamsSchema,
    "Invalid publication ID",
  );
  if (parsed instanceof Response) return parsed;

  try {
    const result = await getPublicPublicationById(parsed.id);
    if (!result) return notFound("Publication not found");
    if (prefersJsonVariant(request, TOPIC_JSON))
      return schemaJsonResponse(publicPublicationWithTopicsSchema, result, {
        headers: topicHeaders,
      });
    const { topics: _, ...article } = result;
    return schemaJsonResponse(publicPublicationDetailSchema, article, {
      headers: jsonHeaders,
    });
  } catch (error) {
    if (error instanceof PublicationReadStorageUnavailableError) {
      return storageUnavailable("Publication body storage unavailable", error);
    }
    return handleRouteError("Failed to fetch publication", error);
  }
}

export async function getPublicPublicationObjectRoute(
  request: Request,
  params: { kind: string; sha256: string },
) {
  const parsed = parseRouteInput(
    params,
    publicationObjectPathParamsSchema,
    "Invalid publication object path",
  );
  if (parsed instanceof Response) return parsed;

  try {
    const result = await getPublicPublicationObjectResponse({
      request,
      kind: parsed.kind,
      sha256: parsed.sha256,
    });
    const response = result ?? notFound("Publication object not found");
    if (parsed.kind === "media" && request.method === "GET") {
      response.headers.set("X-Publication-Media-Image-References", "sha256-v2");
    }
    return response;
  } catch (error) {
    if (error instanceof PublicationReadStorageUnavailableError) {
      return storageUnavailable(
        "Publication object storage unavailable",
        error,
      );
    }
    return handleRouteError("Failed to fetch publication object", error);
  }
}

const imageFailureMessage = "Failed to fetch publication image from origin";

function withImageRetryAfter(response: Response, retryAfterSeconds = 30) {
  response.headers.set("Retry-After", String(Math.max(1, retryAfterSeconds)));
  return response;
}

export async function getPublicPublicationImageRoute(
  request: Request,
  params: { hash: string },
  options: { defer?: (promise: Promise<unknown>) => void } = {},
) {
  const parsed = parseRouteInput(
    params,
    publicationImagePathParamsSchema,
    "Invalid publication image hash",
  );
  if (parsed instanceof Response) return parsed;

  try {
    return await runCloudflareTraceSpan(
      "publication.image.read",
      {},
      async (span) => {
        const result = await getPublicationImageResponse({
          request,
          hash: parsed.hash,
          defer: options.defer,
        });
        if (result === "retry_deferred") {
          span?.setAttribute("http.response.status_code", 502);
          logAppEvent("info", "Deferred a repeat publication image fetch", {
            source: "route-handler",
            event: "publication.image.retry-deferred",
            status: 502,
          });
          return withImageRetryAfter(
            imageFailure(imageFailureMessage, "no-store"),
          );
        }
        const response = result ?? notFound("Publication image not found");
        // An unregistered hash is a capability probe that needs no origin fetch.
        response.headers.set("X-Publication-Image-References", "sha256-v2");
        if (span) {
          span.setAttribute("http.response.status_code", response.status);
          if (response.status === 304) {
            span.setAttribute("publication.image.body_bytes", 0);
          } else if (response.status === 200) {
            const length = response.headers.get("Content-Length");
            if (length !== null)
              span.setAttribute("publication.image.body_bytes", Number(length));
          }
        }
        return response;
      },
    );
  } catch (error) {
    if (error instanceof PublicationImageStorageUnavailableError) {
      return storageUnavailable("Publication image storage unavailable", error);
    }
    if (error instanceof PublicationImageOriginError) {
      return withImageRetryAfter(
        imageOriginFailure(
          imageFailureMessage,
          "publication.image.origin-failure",
          error,
          "no-store",
        ),
        error.retryAfterSeconds,
      );
    }
    return handleRouteError("Failed to fetch publication image", error);
  }
}
