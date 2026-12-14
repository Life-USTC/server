import type { Prisma } from "@/generated/prisma/client";
import { runSerializableTransaction } from "@/lib/db/serializable-transaction";

export class UploadError extends Error {
  code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

// Count completed files and all bytes against the same database snapshot.
// Settlement replaces one live reservation with the inspected object size.
export async function readUploadUsage(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
  replacingKey?: string,
) {
  const [usage] = await tx.$queryRaw<{ count: bigint; usedBytes: bigint }[]>`
    SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) + (
      SELECT COALESCE(SUM(size), 0)
      FROM "UploadPending"
      WHERE "userId" = ${userId} AND "expiresAt" > ${now}
        AND key IS DISTINCT FROM ${replacingKey ?? null}::text
    ) AS "usedBytes"
    FROM "Upload"
    WHERE "userId" = ${userId}
  `;
  return { count: Number(usage.count), usedBytes: Number(usage.usedBytes) };
}

export async function runOwnedUploadSerializableTransaction<T>(
  userId: string,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
  failureMessage: string,
) {
  const normalizedUserId = userId.trim();
  if (!normalizedUserId) throw new Error("RLS user ID is required");

  return runSerializableTransaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.user_id', ${normalizedUserId}, true)`;
    return action(tx);
  }, failureMessage);
}
