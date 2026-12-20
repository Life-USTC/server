import { error } from "@sveltejs/kit";
import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLogs } from "@/lib/audit/write-audit-log";
import { activeSuspensionWhere } from "@/lib/auth/active-suspension";

export async function readModerationComments<
  T extends { id: string; isAnonymous: boolean },
>(
  tx: Prisma.TransactionClient,
  adminUserId: string,
  channel: "web" | "rest",
  load: () => Promise<T[]>,
) {
  const moderator = await tx.user.findFirst({
    where: {
      id: adminUserId,
      isAdmin: true,
      suspensions: { none: activeSuspensionWhere(new Date()) },
    },
    select: { id: true },
  });
  if (!moderator) error(403, "Forbidden");

  const comments = await load();
  // The same transaction must commit the audit before identities can leave
  // the service. Only the comment ID belongs in the audit target.
  await writeAuditLogs(
    comments
      .filter((comment) => comment.isAnonymous)
      .map((comment) => ({
        action: "admin_comment_identity_reveal",
        channel,
        userId: adminUserId,
        targetType: "comment",
        targetId: comment.id,
      })),
    tx,
  );
  return comments;
}
