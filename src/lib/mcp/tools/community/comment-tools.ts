import * as z from "zod";
import { commentMcpTargetReadInputSchema } from "@/features/comments/lib/comment-target-input-schemas";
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
import { runCloudflareTraceSpan } from "@/lib/adapters/cloudflare-runtime";
import { buildPaginatedResponse } from "@/lib/api/helpers";
import type { McpToolRegistrar } from "@/lib/mcp/tool-descriptors";
import {
  getUserId,
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { unresolvedCommentTargetPayload } from "./comment-tool-errors";
import {
  addCommentReactionTool,
  commentCreateInputSchema,
  commentDeleteInputSchema,
  commentReactionInputSchema,
  commentUpdateInputSchema,
  createCommentTool,
  deleteOwnCommentTool,
  removeCommentReactionTool,
  updateOwnCommentTool,
} from "./comment-write-tool-handlers";

const commentsTargetInputSchema = commentMcpTargetReadInputSchema.extend({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  mode: mcpModeInputSchema,
});

const commentThreadInputSchema = z.object({
  commentId: z.string().trim().min(1),
  mode: mcpModeInputSchema,
});

const commentRepliesInputSchema = z.object({
  commentId: z.string().trim().min(1),
  cursor: z.string().trim().min(1).optional(),
  pageSize: z.number().int().min(1).max(20).default(20),
  mode: mcpModeInputSchema,
});

export function registerCommentTools(server: McpToolRegistrar) {
  server.registerTool(
    "community_comment_list",
    {
      description:
        "List visible comments for one course, section, teacher, homework, section-teacher, or young-event target. " +
        "Use page/limit to paginate root comments; each selected root includes a bounded reply preview and repliesNextCursor when more replies are available. " +
        "Returns the same data/pagination/meta envelope, threaded nodes, hidden count, viewer state, reactions, attachments, and action flags as the REST comment list.",
      inputSchema: commentsTargetInputSchema.shape,
    },
    async (args, extra) => {
      const mode = resolveMcpMode(args.mode);
      const resolved = await runCloudflareTraceSpan(
        "target.resolve",
        { targetType: args.targetType },
        () =>
          resolveCommentTargetReference({
            allowDirectSectionTeacherId: true,
            courseJwId: args.courseJwId,
            homeworkId: args.homeworkId,
            rawTargetId: args.targetId,
            sectionJwId: args.sectionJwId,
            sectionTeacherId: args.sectionTeacherId,
            targetType: args.targetType,
            teacherId: args.teacherId,
            youngId: args.youngId,
            verifyExistence: true,
            includeTargetMetadata: true,
          }),
      );
      if (!resolved.ok) {
        const errorPayload = unresolvedCommentTargetPayload(resolved);
        return jsonToolResult(
          {
            success: false,
            found: false,
            error: errorPayload.error,
            message: errorPayload.message,
            hint: errorPayload.hint,
          },
          { mode },
        );
      }

      const viewerUserId = getUserId(extra.http?.authInfo);
      const { comments, hiddenCount, total, viewer } = await loadCommentThread({
        pagination: {
          pageSize: args.limit,
          skip: (args.page - 1) * args.limit,
        },
        target: resolved.target,
        viewerUserId,
      });
      const response = buildPaginatedResponse(
        comments,
        args.page,
        args.limit,
        total,
      );

      return jsonToolResult(
        {
          found: true,
          ...response,
          meta: {
            hiddenCount,
            viewer,
            target: await runCloudflareTraceSpan(
              "target.payload",
              { targetType: resolved.targetType },
              () =>
                commentListTargetPayload(resolved.targetType, resolved.target),
            ),
          },
        },
        { mode },
      );
    },
  );

  server.registerTool(
    "community_comment_replies",
    {
      description:
        "Continue a bounded reply preview for one comment root. Pass repliesNextCursor from community_comment_list or a previous continuation response as cursor. " +
        "The response keeps the root and stable reply ancestry while capping each page.",
      inputSchema: commentRepliesInputSchema.shape,
    },
    async ({ commentId, cursor, mode, pageSize }, extra) => {
      const resolvedMode = resolveMcpMode(mode);
      const result = await loadCommentReplies({
        commentId,
        cursor,
        pageSize,
        viewerUserId: getUserId(extra.http?.authInfo),
      });
      if (!result.ok) {
        return jsonToolResult(
          {
            success: false,
            found: result.error !== "not_found",
            error: result.error,
            message:
              result.error === "not_found"
                ? `Comment ${commentId} was not found`
                : result.error === "invalid_cursor"
                  ? "The reply cursor is invalid or belongs to another thread"
                  : `Comment ${commentId} is not visible to the current viewer`,
          },
          { mode: resolvedMode },
        );
      }
      return jsonToolResult(
        {
          found: true,
          nextCursor: result.nextCursor,
          rootId: result.rootId,
          thread: result.thread,
          viewer: result.viewer,
        },
        { mode: resolvedMode },
      );
    },
  );

  server.registerTool(
    "community_comment_get",
    {
      description:
        "Fetch a bounded visible thread around one comment id. Returns the same focus id, target payload, viewer state, threaded comment nodes, and reply continuation cursor as REST /api/community/comments/[id].",
      inputSchema: commentThreadInputSchema.shape,
    },
    async ({ commentId, mode }, extra) => {
      const resolvedMode = resolveMcpMode(mode);
      const viewerUserId = getUserId(extra.http?.authInfo);
      const result = await loadFocusedCommentThread({
        commentId,
        viewerUserId,
      });

      if (!result.ok) {
        return jsonToolResult(
          {
            success: false,
            found: result.error !== "not_found",
            error: result.error,
            message:
              result.error === "not_found"
                ? `Comment ${commentId} was not found`
                : `Comment ${commentId} is not visible to the current viewer`,
          },
          { mode: resolvedMode },
        );
      }

      return jsonToolResult(
        {
          found: true,
          thread: result.thread,
          focusId: result.focusId,
          hiddenCount: result.hiddenCount,
          viewer: result.viewer,
          target: commentThreadTargetPayload(result.target),
        },
        { mode: resolvedMode },
      );
    },
  );

  server.registerTool(
    "community_comment_create",
    {
      description:
        "Create a comment or reply on one course, section, teacher, homework, section-teacher, or young-event target. " +
        "Requires the authenticated user to be unsuspended and returns the new comment id.",
      inputSchema: commentCreateInputSchema.shape,
    },
    createCommentTool,
  );

  server.registerTool(
    "community_comment_update",
    {
      description:
        "Update the authenticated user's own active comment. Mirrors PATCH /api/community/comments/[id] and returns the updated comment snapshot.",
      inputSchema: commentUpdateInputSchema.shape,
    },
    updateOwnCommentTool,
  );

  server.registerTool(
    "community_comment_delete",
    {
      description:
        "Delete the authenticated user's own comment. Only the owner can use this ordinary-user delete action.",
      inputSchema: commentDeleteInputSchema.shape,
    },
    deleteOwnCommentTool,
  );

  server.registerTool(
    "community_comment_reaction_add",
    {
      description:
        "Add a reaction to a visible active comment. Returns whether a new reaction row was created.",
      inputSchema: commentReactionInputSchema.shape,
    },
    addCommentReactionTool,
  );

  server.registerTool(
    "community_comment_reaction_remove",
    {
      description:
        "Remove the authenticated user's reaction from a comment. Returns whether a reaction row was removed.",
      inputSchema: commentReactionInputSchema.shape,
    },
    removeCommentReactionTool,
  );
}
