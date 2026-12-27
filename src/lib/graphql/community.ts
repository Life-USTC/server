import { GraphQLError } from "graphql";
import { commentTargetMutationInputSchema } from "@/features/comments/lib/comment-target-input-schemas";
import {
  loadCommentReplies,
  loadCommentThread,
  loadFocusedCommentThread,
} from "@/features/comments/server/comment-read-model";
import {
  commentListTargetPayload,
  commentThreadTargetPayload,
} from "@/features/comments/server/comment-target-payload";
import { resolveCommentTargetReference } from "@/features/comments/server/comment-target-resolution";
import {
  type DescriptionTargetType,
  resolveDescriptionTargetReference,
} from "@/features/descriptions/server/description-targets";
import { getResolvedDescriptionPayload } from "@/features/descriptions/server/descriptions-server";
import { getViewerContext } from "@/lib/auth/viewer-context";
import { buildPaginatedResponse, normalizePagination } from "@/lib/pagination";
import { requireGraphqlScope } from "./auth";
import type { GraphqlContext } from "./context";
import { validateOptionalGraphqlId } from "./input-boundaries";
import { requireMutationId } from "./mutation-input";
import { type GraphqlPageInput, normalizeGraphqlPage } from "./pagination";

function readViewer(
  context: GraphqlContext,
  feature: "community.comment" | "community.description",
) {
  if (context.principal.kind === "anonymous") return null;
  return requireGraphqlScope(context.principal, { feature, action: "read" })
    .userId;
}
function failure(code: string, message: string): never {
  throw new GraphQLError(message, { extensions: { code } });
}
function optionalId(value: string | null | undefined, field: string) {
  return value == null ? undefined : requireMutationId(value, field);
}

export const graphqlCommunityResolvers = {
  async comments(
    _parent: unknown,
    args: { target: object; page?: GraphqlPageInput | null },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const parsed = commentTargetMutationInputSchema.safeParse(
      Object.fromEntries(
        Object.entries(args.target).filter(([, value]) => value != null),
      ),
    );
    if (!parsed.success) failure("BAD_USER_INPUT", "Invalid comment target.");
    const { targetId, ...target } = parsed.data;
    const resolved = await resolveCommentTargetReference({
      ...target,
      rawTargetId: targetId,
      allowDirectSectionTeacherId: true,
      verifyExistence: true,
      includeTargetMetadata: true,
    });
    if (!resolved.ok)
      failure(
        resolved.error === "invalid_target" ? "BAD_USER_INPUT" : "NOT_FOUND",
        "Comment target not found or invalid.",
      );
    const pagination = normalizePagination(normalizeGraphqlPage(args.page));
    const result = await loadCommentThread({
      target: resolved.target,
      pagination,
      viewerUserId,
    });
    return {
      items: result.comments,
      pageInfo: buildPaginatedResponse(
        result.comments,
        pagination.page,
        pagination.pageSize,
        result.total,
      ).pagination,
      hiddenCount: result.hiddenCount,
      viewer: result.viewer,
      target: await commentListTargetPayload(
        parsed.data.targetType,
        resolved.target,
      ),
    };
  },
  async comment(
    _parent: unknown,
    args: { id: string },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const result = await loadFocusedCommentThread({
      commentId: requireMutationId(args.id, "id"),
      viewerUserId,
    });
    if (!result.ok)
      failure(
        result.error === "not_found" ? "NOT_FOUND" : "FORBIDDEN",
        "Comment unavailable.",
      );
    return { ...result, target: commentThreadTargetPayload(result.target) };
  },
  async commentReplies(
    _parent: unknown,
    args: { id: string; cursor?: string | null; limit?: number | null },
    context: GraphqlContext,
  ) {
    const viewerUserId = readViewer(context, "community.comment");
    const limit = args.limit ?? 20;
    if (limit < 1 || limit > 20)
      failure("BAD_USER_INPUT", "limit must be between 1 and 20.");
    const result = await loadCommentReplies({
      commentId: requireMutationId(args.id, "id"),
      cursor: optionalId(args.cursor, "cursor"),
      pageSize: limit,
      viewerUserId,
    });
    if (!result.ok)
      failure(
        result.error === "not_found"
          ? "NOT_FOUND"
          : result.error === "forbidden"
            ? "FORBIDDEN"
            : "BAD_USER_INPUT",
        "Comment replies unavailable or cursor invalid.",
      );
    return result;
  },
  async description(
    _parent: unknown,
    args: {
      target: {
        targetType: DescriptionTargetType;
        targetId?: string | null;
        courseJwId?: number | null;
        sectionJwId?: number | null;
        teacherId?: number | null;
        homeworkId?: string | null;
      };
      includeHistory?: boolean | null;
    },
    context: GraphqlContext,
  ) {
    const userId = readViewer(context, "community.description");
    const input = args.target;
    const resolved = await resolveDescriptionTargetReference({
      targetType: input.targetType,
      rawTargetId: optionalId(input.targetId, "targetId"),
      courseJwId: validateOptionalGraphqlId(input.courseJwId, "courseJwId"),
      sectionJwId: validateOptionalGraphqlId(input.sectionJwId, "sectionJwId"),
      teacherId: validateOptionalGraphqlId(input.teacherId, "teacherId"),
      homeworkId: optionalId(input.homeworkId, "homeworkId"),
      verifyExistence: true,
    });
    if (!resolved.ok)
      failure(
        resolved.error === "target_not_found" ? "NOT_FOUND" : "BAD_USER_INPUT",
        "Description target not found or invalid.",
      );
    return getResolvedDescriptionPayload(
      resolved.target,
      await getViewerContext({ userId }),
      { includeHistory: args.includeHistory === true },
    );
  },
};
