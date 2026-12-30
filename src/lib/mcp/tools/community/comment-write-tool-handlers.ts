import type { AuthInfo } from "@modelcontextprotocol/server";
import * as z from "zod";
import { commentMcpTargetMutationInputSchema } from "@/features/comments/lib/comment-target-input-schemas";
import {
  changeCommentReaction,
  createComment,
  deleteOwnComment,
  updateOwnComment,
} from "@/features/comments/server/comment-mutations";
import {
  commentCreateRequestSchema,
  commentReactionRequestSchema,
  commentUpdateRequestSchema,
} from "@/lib/api/schemas/request-comment-mutation-schemas";
import { attributionFromMcpAuthInfo } from "@/lib/audit/principal-attribution";
import {
  getUserId,
  jsonToolResult,
  mcpModeInputSchema,
  resolveMcpMode,
} from "@/lib/mcp/tools/_shared/helpers";
import { commentMutationErrorPayload } from "./comment-tool-errors";

export const commentCreateInputSchema = commentCreateRequestSchema.extend({
  ...commentMcpTargetMutationInputSchema.shape,
  mode: mcpModeInputSchema,
});

export const commentUpdateInputSchema = commentUpdateRequestSchema.extend({
  commentId: z.string().trim().min(1),
  mode: mcpModeInputSchema,
});

export const commentDeleteInputSchema = z.object({
  commentId: z.string().trim().min(1),
  mode: mcpModeInputSchema,
});

export const commentReactionInputSchema = commentReactionRequestSchema.extend({
  commentId: z.string().trim().min(1),
  mode: mcpModeInputSchema,
});

type ToolExtra = { http?: { authInfo?: AuthInfo } };
type CommentCreateInput = z.infer<typeof commentCreateInputSchema>;

function mcpCommentAuditMetadata(authInfo?: AuthInfo) {
  return {
    ...(authInfo ? attributionFromMcpAuthInfo(authInfo) : null),
    source: "mcp" as const,
  };
}

export async function createCommentTool(
  { mode: requestedMode, ...body }: CommentCreateInput,
  extra: ToolExtra,
) {
  const mode = resolveMcpMode(requestedMode);
  const userId = getUserId(extra.http?.authInfo);
  const result = await createComment({
    ...body,
    auditMetadata: mcpCommentAuditMetadata(extra.http?.authInfo),
    userId,
  });

  if (!result.ok) {
    return jsonToolResult(commentMutationErrorPayload(result), { mode });
  }

  return jsonToolResult({ success: true, id: result.comment.id }, { mode });
}

export async function updateOwnCommentTool(
  args: z.infer<typeof commentUpdateInputSchema>,
  extra: ToolExtra,
) {
  const mode = resolveMcpMode(args.mode);
  const userId = getUserId(extra.http?.authInfo);
  const result = await updateOwnComment({
    attachmentIds: args.attachmentIds,
    auditMetadata: mcpCommentAuditMetadata(extra.http?.authInfo),
    body: args.body,
    id: args.commentId,
    isAnonymous: args.isAnonymous,
    userId,
    visibility: args.visibility,
  });

  if (!result.ok) {
    return jsonToolResult(commentMutationErrorPayload(result), { mode });
  }

  return jsonToolResult({ success: true, comment: result.comment }, { mode });
}

export async function deleteOwnCommentTool(
  { commentId, mode }: z.infer<typeof commentDeleteInputSchema>,
  extra: ToolExtra,
) {
  const resolvedMode = resolveMcpMode(mode);
  const userId = getUserId(extra.http?.authInfo);
  const result = await deleteOwnComment({
    auditMetadata: mcpCommentAuditMetadata(extra.http?.authInfo),
    commentId,
    userId,
  });

  if (!result.ok) {
    return jsonToolResult(commentMutationErrorPayload(result), {
      mode: resolvedMode,
    });
  }

  return jsonToolResult({ success: true }, { mode: resolvedMode });
}

function commentReactionTool(operation: "add" | "remove") {
  return async (
    { commentId, mode, type }: z.infer<typeof commentReactionInputSchema>,
    extra: ToolExtra,
  ) => {
    const resolvedMode = resolveMcpMode(mode);
    const result = await changeCommentReaction(
      {
        auditMetadata: mcpCommentAuditMetadata(extra.http?.authInfo),
        commentId,
        type,
        userId: getUserId(extra.http?.authInfo),
      },
      operation,
    );
    return jsonToolResult(
      result.ok
        ? { success: true, changed: result.changed }
        : commentMutationErrorPayload(result),
      { mode: resolvedMode },
    );
  };
}

export const addCommentReactionTool = commentReactionTool("add");
export const removeCommentReactionTool = commentReactionTool("remove");
