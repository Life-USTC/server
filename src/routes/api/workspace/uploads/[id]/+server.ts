import {
  deleteUploadRoute,
  patchUploadRoute,
} from "@/lib/api/routes/upload-management-routes";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Rename one upload.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchUploadRoute(request, { id: params.id }))(request);

/**
 * Delete one upload.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => deleteUploadRoute(request, { id: params.id }))(
    request,
  );
