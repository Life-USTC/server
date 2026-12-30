import { publicationImagePathParamsSchema } from "@/features/publications/lib/publication-read-request-schemas";
import {
  archivePublicationImage,
  listPublicationImagesForArchive,
  PUBLICATION_IMAGE_MAX_BYTES,
  PublicationImageOriginError,
  PublicationImageStorageUnavailableError,
} from "@/features/publications/server/publication-image-service";
import {
  badRequest,
  errorResponse,
  handleRouteError,
  jsonResponse,
  notFound,
  parseRouteSearchParams,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import { publicationImageArchiveQuerySchema } from "@/lib/api/schemas/request-publication-ingestion-schemas";
import {
  publicationImageArchiveListResponseSchema,
  publicationImageArchiveResponseSchema,
} from "@/lib/api/schemas/response-publication-ingestion-schemas";
import { requirePublicationIngestionPrincipal } from "@/lib/auth/publication-ingestion-auth";

function serialArchiveRequired() {
  return errorResponse("Publication image requires a serial origin fetch", 409);
}

function archiveError(error: unknown) {
  if (error instanceof PublicationImageStorageUnavailableError) {
    const response = errorResponse(
      "Publication image storage unavailable",
      503,
    );
    response.headers.set("Retry-After", "60");
    return response;
  }
  if (error instanceof PublicationImageOriginError) {
    if (error.reason === "serial_archive_required")
      return serialArchiveRequired();
    const details = {
      code: error.reason,
      upstreamStatus: error.upstreamStatus,
    };
    if (error.upstreamStatus === 429) {
      return jsonResponse(
        { error: "Publication image origin rate limited", ...details },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(60, error.retryAfterSeconds ?? 0)),
          },
        },
      );
    }
    if (
      error.upstreamStatus === 403 ||
      error.upstreamStatus === 404 ||
      error.upstreamStatus === 410 ||
      error.reason === "content_type" ||
      error.reason === "response_too_large" ||
      error.reason === "redirect_disallowed"
    ) {
      return jsonResponse(
        { error: "Publication image unavailable at its origin", ...details },
        { status: 422 },
      );
    }
    return jsonResponse(
      { error: "Publication image origin unavailable", ...details },
      { status: 502 },
    );
  }
  return handleRouteError("Failed to archive publication image", error);
}

export async function getPublicationImageArchiveListRoute(request: Request) {
  const auth = await requirePublicationIngestionPrincipal(request);
  if (auth instanceof Response) return auth;
  const query = parseRouteSearchParams(
    new URL(request.url).searchParams,
    publicationImageArchiveQuerySchema,
    "Invalid publication image archive cursor",
  );
  if (query instanceof Response) return query;
  try {
    return schemaJsonResponse(
      publicationImageArchiveListResponseSchema,
      await listPublicationImagesForArchive(query.after ?? "", query.limit),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return archiveError(error);
  }
}

export async function archivePublicationImageRoute(
  request: Request,
  hash: string | undefined,
  { sameHostOnly = false }: { sameHostOnly?: boolean } = {},
) {
  const auth = await requirePublicationIngestionPrincipal(request);
  if (auth instanceof Response) return auth;
  const parsed = publicationImagePathParamsSchema.safeParse({ hash });
  if (!parsed.success) {
    return badRequest("Invalid publication image hash");
  }
  const expectedHost = sameHostOnly
    ? request.headers.get("X-Publication-Archive-Origin-Host")?.trim()
    : undefined;
  if (sameHostOnly && (!expectedHost || expectedHost.length > 254)) {
    return badRequest("Invalid publication image origin host");
  }
  let upload: Parameters<typeof archivePublicationImage>[1];
  if (request.method === "PUT") {
    const length = request.headers.get("content-length");
    const size = Number(length);
    const sha256 = request.headers.get("x-content-sha256");
    const contentType = request.headers.get("content-type");
    if (
      !request.body ||
      !length ||
      !/^\d+$/.test(length) ||
      size < 1 ||
      !sha256 ||
      !/^[a-f0-9]{64}$/.test(sha256) ||
      !contentType
    ) {
      return badRequest("Invalid publication image upload headers");
    }
    if (size > PUBLICATION_IMAGE_MAX_BYTES) {
      return jsonResponse(
        {
          error: "Invalid publication image upload headers",
          code: "response_too_large",
        },
        { status: 400 },
      );
    }
    upload = { request, sha256, size, contentType };
  }
  try {
    const status = await archivePublicationImage(
      parsed.data.hash,
      upload,
      expectedHost,
    );
    if (status === "not_found") return notFound("Publication image not found");
    if (status === "serial_archive_required") return serialArchiveRequired();
    if (status === "invalid_image")
      return jsonResponse(
        { error: "Invalid publication image upload", code: status },
        { status: 400 },
      );
    return schemaJsonResponse(publicationImageArchiveResponseSchema, {
      status,
    });
  } catch (error) {
    return archiveError(error);
  }
}
