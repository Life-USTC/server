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
  now: Date,
  replacingKey?: string,
) {
  const [usage] = await tx.$queryRaw<{ count: bigint; usedBytes: bigint }[]>`
    SELECT file_count AS count, used_bytes AS "usedBytes"
    FROM public.read_own_upload_usage(${now}::timestamp, ${replacingKey ?? null}::text)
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
