import type { CommentVisibility } from "@/generated/prisma/client";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import {
  lockCommentUploads,
  syncCommentAttachments,
} from "./comment-attachments";
import { withCommentWrite } from "./comment-db-context";
import {
  type CommentMutationAuditMetadata,
  loadActiveCommentActor,
  loadCommentResponse,
  loadEditableCommentContext,
  loadOwnActiveCommentFailure,
  writeCommentAuditLog,
} from "./comment-mutation-helpers";

export async function updateOwnComment({
  attachmentIds,
  auditMetadata,
  body,
  id,
  isAnonymous,
  userId,
  visibility,
}: {
  attachmentIds?: string[];
  auditMetadata?: CommentMutationAuditMetadata;
  body?: string;
  id: string;
  isAnonymous?: boolean;
  userId: string;
  visibility?: CommentVisibility;
}) {
  const context = await loadEditableCommentContext({ id, userId });
  if (!context.ok) return context;

  try {
    const saved = await withCommentWrite(userId, async (tx) => {
      if (
        attachmentIds !== undefined &&
        !(await lockCommentUploads(tx, userId, attachmentIds, id))
      ) {
        return { ok: false as const, error: "invalid_attachments" as const };
      }

      const result = await tx.comment.updateMany({
        where: { id, status: "active", userId },
        data: {
          body,
          visibility,
          isAnonymous,
        },
      });
      if (result.count !== 1) {
        return loadOwnActiveCommentFailure(tx, id, userId);
      }

      if (attachmentIds !== undefined) {
        await syncCommentAttachments(tx, id, attachmentIds);
      }

      await writeCommentAuditLog(tx, {
        action: "comment_edit",
        commentId: id,
        metadata: auditMetadata,
        userId,
      });
      return { ok: true as const };
    });
    if (!saved.ok) return saved;
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) throw error;
    return { ok: false as const, error: "invalid_attachments" as const };
  }

  const comment = await loadCommentResponse(id, context.viewer);
  if (!comment) {
    return { ok: false as const, error: "not_found" as const };
  }

  return { ok: true as const, comment };
}

export async function deleteOwnComment({
  auditMetadata,
  commentId,
  userId,
}: {
  auditMetadata?: CommentMutationAuditMetadata;
  commentId: string;
  userId: string;
}) {
  const actor = await loadActiveCommentActor(userId);
  if (!actor.ok) return actor;

  return withCommentWrite(userId, async (tx) => {
    const { count } = await tx.comment.updateMany({
      where: { id: commentId, status: "active", userId },
      data: { status: "deleted", deletedAt: new Date() },
    });
    if (!count) return loadOwnActiveCommentFailure(tx, commentId, userId);

    await writeCommentAuditLog(tx, {
      action: "comment_delete",
      commentId,
      metadata: auditMetadata,
      userId,
    });
    return { ok: true as const };
  });
}
