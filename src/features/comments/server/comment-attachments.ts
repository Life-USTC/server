import type { Prisma } from "@/generated/prisma/client";

export async function lockCommentUploads(
  tx: Prisma.TransactionClient,
  userId: string,
  attachmentIds: string[],
  commentId?: string,
) {
  if (attachmentIds.length === 0) return true;
  // Take overlapping claims in a consistent order, including when two comments
  // list the same files in reverse. The unique uploadId still decides conflicts.
  const uploads = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT u.id FROM "Upload" u
    WHERE u."userId" = ${userId} AND u.id = ANY(${attachmentIds}::text[])
      AND NOT EXISTS (
        SELECT 1 FROM "CommentAttachment" a
        WHERE a."uploadId" = u.id AND a."commentId" IS DISTINCT FROM ${commentId ?? null}::text
      )
    ORDER BY u.id FOR NO KEY UPDATE OF u
  `;
  return uploads.length === attachmentIds.length;
}

export async function addCommentAttachments(
  tx: Prisma.TransactionClient,
  commentId: string,
  attachmentIds: string[],
) {
  if (!attachmentIds.length) return;
  await tx.commentAttachment.createMany({
    data: attachmentIds.map((uploadId) => ({ commentId, uploadId })),
  });
}

export async function syncCommentAttachments(
  tx: Prisma.TransactionClient,
  commentId: string,
  attachmentIds: string[],
) {
  await tx.commentAttachment.deleteMany({
    where: { commentId, uploadId: { notIn: attachmentIds } },
  });
  if (!attachmentIds.length) return;

  // Keep IDs and creation times for unchanged links.
  const kept = await tx.commentAttachment.findMany({
    where: { commentId },
    select: { uploadId: true },
  });
  const existing = new Set(kept.map((link) => link.uploadId));
  await addCommentAttachments(
    tx,
    commentId,
    attachmentIds.filter((id) => !existing.has(id)),
  );
}
