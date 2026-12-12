import { getCommentRepliesRoute } from "@/lib/api/routes/comments-replies-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Continue a bounded reply preview for one comment root.
 */
export const GET: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => getCommentRepliesRoute(request, { id: params.id }))(
    request,
  );
