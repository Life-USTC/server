import {
  createComment,
  createCommentReaction,
  deleteCommentReaction,
  deleteOwnComment,
  updateOwnComment,
} from "@/features/comments/server/comment-mutations";
import {
  badRequest,
  createdJsonResponse,
  forbidden,
  handleRouteError,
  jsonResponse,
  notFound,
  parseResourceIdParam,
  parseRouteJsonBody,
  parseRouteSearchParams,
  suspensionForbidden,
} from "@/lib/api/helpers";
import {
  commentCreateRequestSchema,
  commentReactionRequestSchema,
  commentUpdateRequestSchema,
} from "@/lib/api/schemas/request-comment-mutation-schemas";
import { attributionFromApiPrincipal } from "@/lib/audit/principal-attribution";
import { getAuditRequestMetadata } from "@/lib/audit/write-audit-log";
import { type ApiPrincipal, requireExpectedViewer } from "@/lib/auth/api-auth";

type IdParams = { id: string };

function requireCommentWriter(request: Request) {
  return requireExpectedViewer(request, {
    bearerScope: { feature: "community.comment", action: "write" },
  });
}

function commentAudit(request: Request, principal: ApiPrincipal) {
  return {
    ...getAuditRequestMetadata(request),
    ...attributionFromApiPrincipal(principal),
  };
}

type CommentFailure = { error: string; reason?: string | null };

function commentWriteFailure({ error, reason }: CommentFailure) {
  switch (error) {
    case "not_found":
      return notFound();
    case "locked":
      return forbidden("Comment locked");
    case "suspended":
      return suspensionForbidden(reason);
    default:
      return forbidden();
  }
}

export async function postCommentRoute(request: Request) {
  const auth = await requireCommentWriter(request);
  if (auth instanceof Response) return auth;
  const body = await parseRouteJsonBody(
    request,
    commentCreateRequestSchema,
    "Invalid comment request",
  );
  if (body instanceof Response) return body;
  const { body: content, targetId, visibility, isAnonymous, ...target } = body;

  try {
    const result = await createComment({
      ...target,
      auditMetadata: commentAudit(request, auth),
      content,
      rawTargetId: targetId,
      isAnonymous: isAnonymous === true,
      userId: auth.userId,
      visibility: visibility ?? "public",
    });
    if (!result.ok) {
      switch (result.error) {
        case "invalid_target":
          return badRequest("Invalid target");
        case "target_not_found":
          return notFound("Target not found");
        case "parent_not_found":
          return notFound("Parent not found");
        case "target_mismatch":
          return badRequest("Parent target mismatch");
        case "invalid_attachments":
          return badRequest("Invalid attachments");
        case "suspended":
          return suspensionForbidden("reason" in result ? result.reason : null);
        default:
          return forbidden();
      }
    }
    const { id } = result.comment;
    return createdJsonResponse(
      { id },
      `/api/community/comments/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    return handleRouteError("Failed to create comment", error);
  }
}

export async function patchCommentRoute(request: Request, params: IdParams) {
  const id = parseResourceIdParam(params, "comment");
  if (id instanceof Response) return id;
  const auth = await requireCommentWriter(request);
  if (auth instanceof Response) return auth;
  const body = await parseRouteJsonBody(
    request,
    commentUpdateRequestSchema,
    "Invalid comment update",
  );
  if (body instanceof Response) return body;
  try {
    const result = await updateOwnComment({
      ...body,
      auditMetadata: commentAudit(request, auth),
      id,
      userId: auth.userId,
    });
    if (result.ok)
      return jsonResponse({ success: true, comment: result.comment });
    return result.error === "invalid_attachments"
      ? badRequest("Invalid attachments")
      : commentWriteFailure(result);
  } catch (error) {
    return handleRouteError("Failed to update comment", error);
  }
}

export async function deleteCommentRoute(request: Request, params: IdParams) {
  const commentId = parseResourceIdParam(params, "comment");
  if (commentId instanceof Response) return commentId;
  try {
    const auth = await requireCommentWriter(request);
    if (auth instanceof Response) return auth;
    const result = await deleteOwnComment({
      auditMetadata: commentAudit(request, auth),
      commentId,
      userId: auth.userId,
    });
    return result.ok
      ? jsonResponse({ success: true })
      : commentWriteFailure(result);
  } catch (error) {
    return handleRouteError("Failed to delete comment", error);
  }
}

export async function postCommentReactionRoute(
  request: Request,
  params: IdParams,
) {
  const auth = await requireCommentWriter(request);
  if (auth instanceof Response) return auth;
  const commentId = parseResourceIdParam(params, "comment");
  if (commentId instanceof Response) return commentId;
  const body = await parseRouteJsonBody(
    request,
    commentReactionRequestSchema,
    "Invalid reaction",
  );
  if (body instanceof Response) return body;
  try {
    const result = await createCommentReaction({
      auditMetadata: commentAudit(request, auth),
      commentId,
      type: body.type,
      userId: auth.userId,
    });
    if (result.ok) return jsonResponse({ success: true });
    if (result.error === "not_found") return notFound();
    return result.error === "suspended"
      ? suspensionForbidden("reason" in result ? result.reason : null)
      : forbidden();
  } catch (error) {
    return handleRouteError("Failed to add reaction", error);
  }
}

export async function deleteCommentReactionRoute(
  request: Request,
  params: IdParams,
) {
  const auth = await requireCommentWriter(request);
  if (auth instanceof Response) return auth;
  const commentId = parseResourceIdParam(params, "comment");
  if (commentId instanceof Response) return commentId;
  const body = parseRouteSearchParams(
    new URL(request.url).searchParams,
    commentReactionRequestSchema,
    "Invalid reaction",
    { logErrors: true },
  );
  if (body instanceof Response) return body;
  try {
    const result = await deleteCommentReaction({
      auditMetadata: commentAudit(request, auth),
      commentId,
      type: body.type,
      userId: auth.userId,
    });
    if (result.ok) return jsonResponse({ success: true });
    return result.error === "suspended"
      ? suspensionForbidden("reason" in result ? result.reason : null)
      : forbidden();
  } catch (error) {
    return handleRouteError("Failed to remove reaction", error);
  }
}
