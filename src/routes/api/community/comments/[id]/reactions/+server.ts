import { postCommentReactionRoute } from "@/lib/api/routes/comment-reaction-create-route";
import { deleteCommentReactionRoute } from "@/lib/api/routes/comment-reaction-delete-route";
import { observedApiRoute } from "@/lib/log/api-observability";
import type { RequestHandler } from "./$types";

/**
 * Add one reaction to a comment.
 */
export const POST: RequestHandler = ({ request, params }) =>
  observedApiRoute(() => postCommentReactionRoute(request, { id: params.id }))(
    request,
  );

/**
 * Remove one reaction from a comment.
 */
export const DELETE: RequestHandler = ({ request, params }) =>
  observedApiRoute(() =>
    deleteCommentReactionRoute(request, { id: params.id }),
  )(request);
