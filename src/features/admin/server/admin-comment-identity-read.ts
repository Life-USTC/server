import { error } from "@sveltejs/kit";
import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLogs } from "@/lib/audit/write-audit-log";
import { activeSuspensionWhere } from "@/lib/auth/active-suspension";

type ModeratedComment = { id: string; isAnonymous: boolean };

export async function readModerationComments<
  T extends ModeratedComment[] | { data: ModeratedComment[] },
>(
  tx: Prisma.TransactionClient,
  adminUserId: string,
  channel: "web" | "rest",
  load: () => Promise<T>,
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

  const result = await load();
  const comments = Array.isArray(result) ? result : result.data;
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
  return result;
}
