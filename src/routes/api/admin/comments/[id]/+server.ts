import { patchAdminCommentRoute } from "@/lib/api/routes/admin-comment-update-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Moderate one comment.
 */
export const PATCH: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => patchAdminCommentRoute(request, { id: params.id }))(
    request,
  );
