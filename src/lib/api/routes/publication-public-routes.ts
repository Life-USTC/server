import { collapsePublicationListSearchParams } from "@/features/publications/lib/publication-read-request-schemas";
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
  errorResponse,
  handleRouteError,
  notFound,
  parseRouteParams,
  parseRouteQuery,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import {
  publicationIdPathParamsSchema,
  publicationImagePathParamsSchema,
  publicationObjectPathParamsSchema,
  publicationsQuerySchema,
} from "@/lib/api/schemas/request-schemas";
import {
  publicPublicationDetailSchema,
  publicPublicationSourceDirectoryResponseSchema,
  publicPublicationsResponseSchema,
  publicPublicationsWithTopicsSchema,
  publicPublicationWithTopicsSchema,
} from "@/lib/api/schemas/response-schemas";
import { logRouteFailure } from "@/lib/log/app-logger";
import { runCloudflareTraceSpan } from "@/lib/ports/runtime";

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

function wantsTopics(request: Request) {
  const accept = request.headers.get("Accept")?.toLowerCase() ?? "";
  let topics = 0;
  let json = 0;
  for (const range of accept.split(",")) {
    const [type, ...params] = range.split(";").map((s) => s.trim());
    const weight = params.find((p) => p.startsWith("q="));
    const q = weight === undefined ? 1 : Number(weight.slice(2));
    if (!(q > 0 && q <= 1)) continue;
    if (type === TOPIC_JSON) topics = Math.max(topics, q);
    if (type === "application/json") json = Math.max(json, q);
  }
  return topics > 0 && topics >= json;
}

export async function getPublicationsRoute(request: Request) {
  const parsed = parseRouteQuery(
    // The list page submits its source and level checkboxes as repeated
    // params; REST clients use the documented comma-separated form. Collapse
    // the former into the latter so one schema validates both (issue #1069).
    collapsePublicationListSearchParams(new URL(request.url).searchParams),
    publicationsQuerySchema,
    "Invalid publication query",
    { pagination: PUBLICATION_LIST_PAGINATION, logErrors: true },
  );
  if (parsed instanceof Response) return parsed;

  try {
    const result = await listPublications({
      filters: parsed.query,
      pagination: parsed.pagination,
    });
    if (wantsTopics(request))
      return schemaJsonResponse(publicPublicationsWithTopicsSchema, result, {
        headers: topicHeaders,
      });
    return schemaJsonResponse(
      publicPublicationsResponseSchema,
      { ...result, data: result.data.map(({ topics: _, ...row }) => row) },
      { headers: jsonHeaders },
    );
  } catch (error) {
    return handleRouteError("Failed to fetch publications", error);
  }
}

export async function getPublicationSourcesRoute(_request: Request) {
  try {
    const result = await listPublicationSourceDirectory();
    return schemaJsonResponse(
      publicPublicationSourceDirectoryResponseSchema,
      result,
      { headers: PUBLICATION_READ_CACHE_HEADERS },
    );
  } catch (error) {
    return handleRouteError("Failed to fetch publication sources", error);
  }
}

export async function getPublicPublicationRoute(
  request: Request,
  params: { id: string },
) {
  const parsed = await parseRouteParams(
    Promise.resolve(params),
    publicationIdPathParamsSchema,
    "Invalid publication ID",
  );
  if (parsed instanceof Response) return parsed;

  try {
    const result = await getPublicPublicationById(parsed.id);
    if (!result) return notFound("Publication not found");
    if (wantsTopics(request))
      return schemaJsonResponse(publicPublicationWithTopicsSchema, result, {
        headers: topicHeaders,
      });
    const { topics: _, ...article } = result;
    return schemaJsonResponse(publicPublicationDetailSchema, article, {
      headers: jsonHeaders,
    });
  } catch (error) {
    if (error instanceof PublicationReadStorageUnavailableError) {
      const response = handleRouteError(
        "Publication body storage unavailable",
        error,
        503,
      );
      response.headers.set("Retry-After", "60");
      return response;
    }
    return handleRouteError("Failed to fetch publication", error);
  }
}

export async function getPublicPublicationObjectRoute(
  request: Request,
  params: { kind: string; sha256: string },
) {
  const parsed = await parseRouteParams(
    Promise.resolve(params),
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
    if (!result) return notFound("Publication object not found");
    return result;
  } catch (error) {
    if (error instanceof PublicationReadStorageUnavailableError) {
      const response = handleRouteError(
        "Publication object storage unavailable",
        error,
        503,
      );
      response.headers.set("Retry-After", "60");
      return response;
    }
    return handleRouteError("Failed to fetch publication object", error);
  }
}

export async function getPublicPublicationImageRoute(
  request: Request,
  params: { hash: string },
  options: { defer?: (promise: Promise<unknown>) => void } = {},
) {
  const parsed = await parseRouteParams(
    Promise.resolve(params),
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
        const response = result ?? notFound("Publication image not found");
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
      const response = handleRouteError(
        "Publication image storage unavailable",
        error,
        503,
      );
      response.headers.set("Retry-After", "60");
      return response;
    }
    if (error instanceof PublicationImageOriginError) {
      const message = "Failed to fetch publication image from origin";
      logRouteFailure(message, 502, error, {
        source: "route-handler",
        event: "publication.image.origin-failure",
        originFailureReason: error.reason,
        ...(error.upstreamStatus === undefined
          ? {}
          : { upstreamStatus: error.upstreamStatus }),
      });
      const response = errorResponse(message, 502);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    return handleRouteError("Failed to fetch publication image", error);
  }
}
