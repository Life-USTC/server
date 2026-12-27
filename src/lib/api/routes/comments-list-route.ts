import { loadCommentListPage } from "@/features/comments/server/comment-read-model";
import { resolveCommentListTarget } from "@/features/comments/server/comment-target-resolution";
import {
  badRequest,
  handleRouteError,
  jsonResponse,
  notFound,
  parseRouteQuery,
} from "@/lib/api/helpers";
import { commentsQuerySchema } from "@/lib/api/schemas/content-query-schemas";
import { resolveOptionalApiUserId } from "@/lib/auth/api-auth";

export async function getCommentsRoute(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = parseRouteQuery(
    searchParams,
    commentsQuerySchema,
    "Invalid target",
    { pagination: { defaultPageSize: 20, maxPageSize: 100 } },
  );
  if (parsed instanceof Response) {
    return parsed;
  }
  try {
    const resolved = await resolveCommentListTarget(parsed.query);
    if (!resolved.ok)
      return resolved.error === "invalid_target"
        ? badRequest("Invalid target")
        : notFound();

    const viewerUserId = await resolveOptionalApiUserId(request, {
      feature: "community.comment",
      action: "read",
    });
    if (viewerUserId instanceof Response) return viewerUserId;
    return jsonResponse(
      await loadCommentListPage(resolved, parsed.pagination, viewerUserId),
    );
  } catch (error) {
    return handleRouteError("Failed to fetch comments", error);
  }
}
