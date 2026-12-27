import { loadFocusedCommentThread } from "@/features/comments/server/comment-read-model";
import { commentThreadTargetPayload } from "@/features/comments/server/comment-target-payload";
import {
  forbidden,
  handleRouteError,
  jsonResponse,
  notFound,
  parseResourceIdParam,
} from "@/lib/api/helpers";
import { resolveOptionalApiUserId } from "@/lib/auth/api-auth";

type IdParams = { id: string };

export async function getCommentRoute(request: Request, params: IdParams) {
  const id = parseResourceIdParam(params, "comment");
  if (id instanceof Response) return id;

  try {
    const viewerUserId = await resolveOptionalApiUserId(request, {
      feature: "community.comment",
      action: "read",
    });
    if (viewerUserId instanceof Response) return viewerUserId;
    const result = await loadFocusedCommentThread({
      commentId: id,
      viewerUserId,
    });

    if (!result.ok && result.error === "not_found") {
      return notFound();
    }
    if (!result.ok) {
      return forbidden();
    }

    return jsonResponse({
      thread: result.thread,
      focusId: result.focusId,
      hiddenCount: result.hiddenCount,
      viewer: result.viewer,
      target: commentThreadTargetPayload(result.target),
    });
  } catch (error) {
    return handleRouteError("Failed to fetch comment", error);
  }
}
