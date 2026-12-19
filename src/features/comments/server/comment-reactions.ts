import type { CommentReactionType } from "@/generated/prisma/client";
import { withCommentWrite } from "./comment-db-context";
import { canViewerWriteCommentInteraction } from "./comment-interaction-policy";
import {
  type CommentMutationAuditMetadata,
  loadActiveCommentActor,
  lockCommentForInteraction,
  writeCommentAuditLog,
} from "./comment-mutation-helpers";

type ReactionInput = {
  auditMetadata?: CommentMutationAuditMetadata;
  commentId: string;
  type: CommentReactionType;
  userId: string;
};

export function createCommentReaction(input: ReactionInput) {
  return changeReaction(input, "add");
}

export function deleteCommentReaction(input: ReactionInput) {
  return changeReaction(input, "remove");
}

async function changeReaction(
  { auditMetadata, commentId, type, userId }: ReactionInput,
  operation: "add" | "remove",
) {
  const actor = await loadActiveCommentActor(userId);
  if (!actor.ok) return actor;

  return withCommentWrite(userId, async (tx) => {
    const locked = await lockCommentForInteraction(tx, commentId);
    const comment = await tx.comment.findUnique({
      where: { id: commentId },
      select: { status: true, visibility: true },
    });
    if (!comment) {
      return operation === "remove"
        ? { ok: true as const, changed: false }
        : { ok: false as const, error: "not_found" as const };
    }
    if (!locked || !canViewerWriteCommentInteraction(comment, actor.viewer)) {
      return { ok: false as const, error: "locked" as const };
    }

    const key = { commentId, userId, type };
    const { count } =
      operation === "add"
        ? await tx.commentReaction.createMany({
            data: [key],
            skipDuplicates: true,
          })
        : await tx.commentReaction.deleteMany({ where: key });
    if (count) {
      await writeCommentAuditLog(tx, {
        action: "comment_react",
        commentId,
        metadata: auditMetadata,
        operation,
        reactionType: type,
        userId,
      });
    }
    return { ok: true as const, changed: count > 0 };
  });
}
