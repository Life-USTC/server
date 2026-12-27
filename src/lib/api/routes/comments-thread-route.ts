import { loadFocusedCommentThread } from "@/features/comments/server/comment-read-model";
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

    const { ok: _ok, ...payload } = result;
    return jsonResponse(payload);
  } catch (error) {
    return handleRouteError("Failed to fetch comment", error);
  }
}
