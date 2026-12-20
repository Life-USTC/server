import type { YoungProjection } from "@/features/young/server/young-notification-state";
import type { Prisma } from "@/generated/prisma/client";
import type { SectionSnapshot } from "./section-notification-state";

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

type InboxChange =
  | (PendingChange<YoungProjection> & { topic: "young" })
  | (PendingChange<SectionSnapshot> & { topic: "section" });

export async function pendingChanges(
  tx: Prisma.TransactionClient,
  userId: string,
  scope: "workspace" | "young",
) {
  const topics = scope === "workspace" ? ["young", "section"] : ["young"];
  const rows = await tx.$queryRaw<InboxChange[]>`
    SELECT c.id AS cursor, c.topic, c.entity, n.revision, n.batch, n."recordedAt", n.previous, n.current
    FROM "NotificationCursor" c
    JOIN "NotificationChange" n ON n.topic = c.topic AND n.entity = c.entity
      AND n.revision > c.revision
    WHERE c."userId" = ${userId} AND c.topic = ANY(${topics}::text[])
    ORDER BY c.topic DESC, c.entity, n.revision
    FOR UPDATE OF c
  `;
  return {
    all: rows,
    young: rows.filter((change) => change.topic === "young"),
    sections: rows.filter((change) => change.topic === "section"),
  };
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
