import { Prisma } from "@/generated/prisma/client";

export class UploadError extends Error {
  code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

// Count completed files and all bytes against the same database snapshot.
// Settlement replaces one live reservation with the inspected object size.
export function uploadUsageSql(now: Date, replacingKey?: string) {
  return Prisma.sql`public.read_own_upload_usage(${now.toISOString()}::timestamp, ${replacingKey ?? null}::text)`;
}

export async function readUploadUsedBytes(
  tx: Prisma.TransactionClient,
  now: Date,
  replacingKey?: string,
) {
  const [usage] = await tx.$queryRaw<{ usedBytes: bigint }[]>`
    SELECT used_bytes AS "usedBytes"
    FROM ${uploadUsageSql(now, replacingKey)}
  `;
  return Number(usage.usedBytes);
}
