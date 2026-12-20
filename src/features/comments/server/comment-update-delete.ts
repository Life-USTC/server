import type { CommentVisibility } from "@/generated/prisma/client";
import { writeAuditLogs } from "@/lib/audit/write-audit-log";
import { withUserDbContext } from "@/lib/db/prisma";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import {
  lockCommentUploads,
  syncCommentAttachments,
} from "./comment-attachments";
import { withCommentWrite } from "./comment-db-context";
import {
  type CommentMutationAuditMetadata,
  type CommentMutationError,
  commentAuditLogParams,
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

type DeletedComment = {
  id: string;
  error: CommentMutationError | null;
  reason: string | null;
};

export function deleteOwnComments({
  auditMetadata,
  ids,
  userId,
}: {
  auditMetadata?: CommentMutationAuditMetadata;
  ids: readonly string[];
  userId: string;
}) {
  return withUserDbContext(userId, async (tx) => {
    const rows = await tx.$queryRaw<DeletedComment[]>`
      SELECT comment_id AS id, error_code AS error, suspension_reason AS reason
      FROM public.delete_own_comments(${ids}::text[])
      ORDER BY position_no
    `;
    await writeAuditLogs(
      rows
        .filter((row) => !row.error)
        .map(({ id }) =>
          commentAuditLogParams({
            action: "comment_delete",
            commentId: id,
            metadata: auditMetadata,
            userId,
          }),
        ),
      tx,
    );
    return rows;
  });
}

export async function deleteOwnComment(input: {
  auditMetadata?: CommentMutationAuditMetadata;
  commentId: string;
  userId: string;
}) {
  const [{ error, reason }] = await deleteOwnComments({
    ...input,
    ids: [input.commentId],
  });
  if (error === "suspended") return { ok: false, error, reason } as const;
  if (error) return { ok: false, error } as const;
  return { ok: true } as const;
}
