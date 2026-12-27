import { sanitizeFilename } from "@/features/uploads/lib/upload-utils";
import {
  deleteOwnedUpload,
  listUploadPage,
  renameOwnedUpload,
} from "@/features/uploads/server/upload-service";
import {
  badRequest,
  errorResponse,
  forbidden,
  getRequestSearchParams,
  handleRouteError,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
  parseRouteQuery,
  suspensionForbidden,
} from "@/lib/api/helpers";
import { uploadsQuerySchema } from "@/lib/api/schemas/content-query-schemas";
import { uploadRenameRequestSchema } from "@/lib/api/schemas/request-upload-mutation-schemas";
import { attributionFromApiPrincipal } from "@/lib/audit/principal-attribution";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";
import {
  type ApiPrincipal,
  requireAuthPrincipal,
  requireWriteAuth,
  requireWriteAuthPrincipal,
} from "@/lib/auth/api-auth";

type IdParams = { id: string };

type OwnedUploadMutationFailure = {
  error: "forbidden" | "not_found" | "storage_delete_failed" | "suspended";
  reason?: string | null;
};

function mapOwnedUploadMutationFailure(result: OwnedUploadMutationFailure) {
  if (result.error === "suspended") {
    return suspensionForbidden("reason" in result ? result.reason : null);
  }
  if (result.error === "forbidden") return forbidden();
  if (result.error === "storage_delete_failed") {
    return errorResponse("Failed to delete upload object", 502);
  }
  return notFound();
}

export async function getUploadsRoute(request: Request) {
  return withUploadAuth(
    request,
    "Failed to list uploads",
    async (principal) => {
      const parsed = parseRouteQuery(
        getRequestSearchParams(request),
        uploadsQuerySchema,
        "Invalid uploads query",
        { pagination: { defaultPageSize: 20, maxPageSize: 100 } },
      );
      if (parsed instanceof Response) return parsed;

      return jsonResponse(
        await listUploadPage(principal.userId, parsed.pagination),
      );
    },
  );
}

export async function patchUploadRoute(request: Request, params: IdParams) {
  const uploadId = parseResourceIdParam(params, "upload");
  if (uploadId instanceof Response) return uploadId;

  const auth = await requireWriteAuth(request);
  if (auth instanceof Response) return auth;

  const parsedBody = await parseRouteJsonBody(
    request,
    uploadRenameRequestSchema,
    "Invalid update payload",
  );
  if (parsedBody instanceof Response) {
    return parsedBody;
  }

  const filename = sanitizeFilename(parsedBody.filename);
  if (!filename) {
    return badRequest("Filename required");
  }

  try {
    const result = await renameOwnedUpload({
      filename,
      id: uploadId,
      userId: auth.userId,
    });
    return result.ok
      ? jsonResponse({ upload: result.upload })
      : mapOwnedUploadMutationFailure(result);
  } catch (error) {
    return handleRouteError("Failed to rename upload", error);
  }
}

export async function deleteUploadRoute(request: Request, params: IdParams) {
  const uploadId = parseResourceIdParam(params, "upload");
  if (uploadId instanceof Response) return uploadId;

  return withUploadAuth(
    request,
    "Failed to delete upload",
    async (principal) => {
      const result = await deleteOwnedUpload({
        audit: {
          ...getAuditRequestMetadata(request),
          ...attributionFromApiPrincipal(principal),
        },
        id: uploadId,
        userId: principal.userId,
      });
      if (!result.ok) {
        return mapOwnedUploadMutationFailure(result);
      }

      return jsonResponse({
        deletedId: result.deletedId,
        deletedSize: result.deletedSize,
      });
    },
    { write: true },
  );
}

async function withUploadAuth(
  request: Request,
  errorMessage: string,
  action: (principal: ApiPrincipal) => Promise<Response>,
  options: { write?: boolean } = {},
) {
  const auth = options.write
    ? await requireWriteAuthPrincipal(request)
    : await requireAuthPrincipal(request, {
        bearerScope: { feature: "workspace.upload", action: "read" },
      });
  if (auth instanceof Response) return auth;

  try {
    return await action(auth);
  } catch (error) {
    return handleRouteError(errorMessage, error);
  }
}
