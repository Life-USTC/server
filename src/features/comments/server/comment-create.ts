import type { CommentVisibility, Prisma } from "@/generated/prisma/client";
import { isPrismaUniqueConstraintError } from "@/lib/db/prisma-errors";
import {
  addCommentAttachments,
  lockCommentUploads,
} from "./comment-attachments";
import { withCommentWrite } from "./comment-db-context";
import { canViewerWriteCommentInteraction } from "./comment-interaction-policy";
import {
  type CommentMutationAuditMetadata,
  type CreateCommentError,
  loadActiveCommentActor,
  lockCommentForInteraction,
  writeCommentAuditLog,
} from "./comment-mutation-helpers";
import { lockCommentAssignment } from "./comment-section-teacher";
import type { ViewerInfo } from "./comment-serialization";
import {
  type CommentTargetInput,
  type ResolvedCommentMutationTarget,
  resolveCommentMutationTargetReference,
} from "./comment-target-resolution";

type CreateCommentInput = CommentTargetInput & {
  attachmentIds?: string[];
  auditMetadata?: CommentMutationAuditMetadata;
  body: string;
  isAnonymous?: boolean | null;
  parentId?: string | null;
  userId: string;
  visibility?: CommentVisibility | null;
};

export async function createComment({
  attachmentIds,
  auditMetadata,
  body,
  isAnonymous,
  parentId,
  userId,
  visibility,
  ...target
}: CreateCommentInput) {
  const actor = await loadActiveCommentActor(userId);
  if (!actor.ok) return actor;

  const reference = await resolveCommentMutationTargetReference(target);
  if (!reference.ok) {
    return {
      ok: false as const,
      error: reference.error as Extract<
        CreateCommentError,
        "invalid_target" | "target_not_found"
      >,
      targetId: reference.targetId,
      targetType: reference.targetType,
    };
  }

  let result: Awaited<ReturnType<typeof createCommentRecord>>;
  try {
    result = await createCommentRecord({
      attachmentIds: attachmentIds ?? [],
      content: body,
      isAnonymous: isAnonymous === true,
      auditMetadata,
      parentId,
      target: reference,
      userId,
      viewer: actor.viewer,
      visibility: visibility ?? "public",
    });
  } catch (error) {
    if (!isPrismaUniqueConstraintError(error)) throw error;
    return {
      ok: false as const,
      error: "invalid_attachments" as CreateCommentError,
    };
  }
  if (!result.ok) return result;

  return { ok: true as const, comment: result.comment };
}

async function createCommentRecord({
  attachmentIds,
  auditMetadata,
  content,
  isAnonymous,
  parentId,
  target,
  userId,
  viewer,
  visibility,
}: {
  attachmentIds: string[];
  auditMetadata?: CommentMutationAuditMetadata;
  content: string;
  isAnonymous: boolean;
  parentId?: string | null;
  target: Extract<ResolvedCommentMutationTarget, { ok: true }>;
  userId: string;
  viewer: ViewerInfo;
  visibility: CommentVisibility;
}) {
  return withCommentWrite(userId, async (tx) => {
    if (!(await lockCommentUploads(tx, userId, attachmentIds))) {
      return { ok: false as const, error: "invalid_attachments" as const };
    }

    const assignment =
      "sectionId" in target
        ? { sectionId: target.sectionId, teacherId: target.teacherId }
        : null;
    if (
      assignment &&
      !(await lockCommentAssignment(
        tx,
        assignment.sectionId,
        assignment.teacherId,
      ))
    ) {
      return {
        ok: false as const,
        error: "target_not_found" as const,
        targetType: "section-teacher" as const,
        targetId: undefined,
      };
    }

    let whereTarget = "whereTarget" in target ? target.whereTarget : {};
    // A rejected reply must not create or reactivate a discussion target.
    if (assignment && parentId) {
      const existing = await tx.sectionTeacher.findUnique({
        where: { sectionId_teacherId: assignment },
        select: { id: true },
      });
      if (!existing)
        return { ok: false as const, error: "target_mismatch" as const };
      whereTarget = { sectionTeacherId: existing.id };
    }
    const parent = await resolveCreateCommentParentForWrite({
      parentId,
      tx,
      viewer,
      whereTarget,
    });
    if (!parent.ok) return parent;

    if (assignment) {
      const saved = await tx.sectionTeacher.upsert({
        where: { sectionId_teacherId: assignment },
        create: assignment,
        update: { retiredAt: null },
        select: { id: true },
      });
      whereTarget = { sectionTeacherId: saved.id };
    }

    const comment = await tx.comment.create({
      data: {
        body: content,
        visibility,
        status: "active",
        isAnonymous,
        authorName: null,
        userId,
        parentId: parent.parentId,
        rootId: parent.rootId,
        ...whereTarget,
      },
    });

    if (!parent.rootId) {
      await tx.comment.update({
        where: { id: comment.id },
        data: { rootId: comment.id },
      });
    }

    await addCommentAttachments(tx, comment.id, attachmentIds);

    await writeCommentAuditLog(tx, {
      action: "comment_create",
      commentId: comment.id,
      metadata: auditMetadata,
      userId,
    });

    return { ok: true as const, comment };
  });
}

async function resolveCreateCommentParentForWrite({
  parentId,
  tx,
  viewer,
  whereTarget,
}: {
  parentId: string | null | undefined;
  tx: Prisma.TransactionClient;
  viewer: ViewerInfo;
  whereTarget: Record<string, unknown>;
}) {
  if (!parentId) {
    return { ok: true as const, parentId: null, rootId: null };
  }

  if (!(await lockCommentForInteraction(tx, parentId))) {
    return { ok: false as const, error: "parent_not_found" as const };
  }

  const parent = await tx.comment.findUnique({
    where: { id: parentId },
  });
  if (!parent) {
    return { ok: false as const, error: "parent_not_found" as const };
  }
  if (!canViewerWriteCommentInteraction(parent, viewer)) {
    return { ok: false as const, error: "locked" as const };
  }

  const sameTarget = Object.entries(whereTarget).every(
    ([key, value]) => parent[key as keyof typeof parent] === value,
  );
  if (!sameTarget) {
    return { ok: false as const, error: "target_mismatch" as const };
  }

  return {
    ok: true as const,
    parentId: parent.id,
    rootId: parent.rootId ?? parent.id,
  };
}
