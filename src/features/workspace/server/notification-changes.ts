import type { Prisma } from "@/generated/prisma/client";

/** Call inside the owner's locked refresh transaction. A cursor belongs to a
 * single save, so a replacement cannot inherit the previous save's backlog. */
export type PendingChange<T> = {
  cursor: string;
  entity: string;
  revision: number;
  batch: string;
  recordedAt: Date;
  previous: T;
  current: T;
};

export async function pendingChanges<T>(
  tx: Prisma.TransactionClient,
  userId: string,
  topic: "section" | "young",
) {
  return tx.$queryRaw<PendingChange<T>[]>`
    SELECT c.id AS cursor, c.entity, n.revision, n.batch, n."recordedAt", n.previous, n.current
    FROM "NotificationCursor" c
    JOIN "NotificationChange" n ON n.topic = c.topic AND n.entity = c.entity
      AND n.revision > c.revision
    WHERE c."userId" = ${userId} AND c.topic = ${topic}
    ORDER BY c.entity, n.revision
    FOR UPDATE OF c
  `;
}

export async function advanceCursors(
  tx: Prisma.TransactionClient,
  userId: string,
  changes: PendingChange<unknown>[],
) {
  if (!changes.length) return;
  const latest = new Map(
    changes.map(({ cursor, revision }) => [cursor, revision]),
  );
  const count = await tx.$executeRaw`
    UPDATE "NotificationCursor" c SET revision = p.value::int
    FROM jsonb_each_text(${JSON.stringify(Object.fromEntries(latest))}::jsonb) p
    WHERE c."userId" = ${userId} AND c.id = p.key AND c.revision < p.value::int
  `;
  if (count !== latest.size)
    throw new Error("Favorite changed during notification refresh");
}
