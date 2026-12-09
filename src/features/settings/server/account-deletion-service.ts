import { type AuditLogParams, fireAuditLog } from "@/lib/audit/write-audit-log";
import { authPrisma } from "@/lib/db/auth-prisma";
import { runSerializableTransaction } from "@/lib/db/serializable-transaction";
import {
  getAccountActivityDeletionKey,
  recordAccountActivityLifecycle,
} from "@/lib/metrics/account-activity-producer";

type DeleteOwnAccountResult =
  | { ok: true }
  | {
      ok: false;
      reason: "cannot_remove_last_admin" | "not_found" | "unauthorized";
    };

export type AccountDeletionAuditContext = Pick<
  AuditLogParams,
  "channel" | "ipAddress" | "requestId" | "userAgent"
> & { sessionId: string };

export async function deleteOwnAccount(
  userId: string,
  audit: AccountDeletionAuditContext,
): Promise<DeleteOwnAccountResult> {
  userId = userId.trim();
  if (!userId) throw new Error("Account deletion user ID is required");

  try {
    const auditId = crypto.randomUUID();
    const accountKey = await getAccountActivityDeletionKey(userId);
    const [row] = await runSerializableTransaction(
      async (tx) => {
        const result = await tx.$queryRaw<
          Array<{
            status:
              | "cannot_remove_last_admin"
              | "deleted"
              | "not_found"
              | "unauthorized";
          }>
        >`SELECT public.delete_own_account(
          ${userId},
          ${auditId},
          ${audit.channel ?? "web"},
          ${audit.ipAddress ?? null},
          ${audit.userAgent ?? null},
          ${audit.sessionId},
          ${audit.requestId ?? null}
        ) AS status`;
        // Account deletion and the durable tombstone commit together.
        if (result[0]?.status === "deleted" && accountKey) {
          await tx.$executeRaw`
            INSERT INTO public."AccountActivityDeletionOutbox" ("accountKey")
            VALUES (${accountKey})
            ON CONFLICT DO NOTHING
          `;
        }
        return result;
      },
      "Failed to delete account",
      authPrisma,
    );
    if (!row || row.status === "not_found") {
      await fireAuditLog({
        action: "account_delete",
        outcome: "denied",
        targetType: "user",
        metadata: { reason: "not_found", selfService: true },
        ...audit,
      });
      return { ok: false, reason: "not_found" };
    }
    if (row.status === "cannot_remove_last_admin") {
      return { ok: false, reason: "cannot_remove_last_admin" };
    }
    if (row.status === "unauthorized") {
      return { ok: false, reason: "unauthorized" };
    }
    recordAccountActivityLifecycle("account.deleted", userId);
    return { ok: true };
  } catch (error) {
    await fireAuditLog({
      action: "account_delete",
      outcome: "failure",
      subjectUserId: userId,
      targetId: userId,
      targetType: "user",
      userId,
      metadata: { selfService: true },
      ...audit,
    });
    throw error;
  }
}
