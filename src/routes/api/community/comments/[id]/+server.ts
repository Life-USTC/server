import { deleteCommentRoute } from "@/lib/api/routes/comments-delete-route";
import { getCommentRoute } from "@/lib/api/routes/comments-thread-route";
import { patchCommentRoute } from "@/lib/api/routes/comments-update-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Get comment thread.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getCommentRoute(request, { id: params.id }))(request);

/**
 * Update one comment.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchCommentRoute(request, { id: params.id }))(
    request,
  );

/**
 * Delete one comment.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => deleteCommentRoute(request, { id: params.id }))(
    request,
  );
