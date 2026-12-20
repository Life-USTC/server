import { Prisma } from "@/generated/prisma/client";

const sources = {
  young: Prisma.sql`"YoungNotification"`,
  campus: Prisma.sql`"CampusNotification"`,
  recurring: Prisma.sql`"WorkspaceReminderOccurrence"`,
};

/** Check visibility and lock the owner row before deciding which reader
 * records the receipt. A retry succeeds without changing the first read. */
export async function acknowledgeNotification(
  tx: Prisma.TransactionClient,
  source: keyof typeof sources,
  userId: string,
  id: string,
  now: Date,
  visible: Prisma.Sql,
) {
  const table = sources[source];
  const [row] = await tx.$queryRaw<{ success: boolean }[]>`
    WITH target AS (
      SELECT n.id, n."readAt" FROM ${table} n
      WHERE n."userId"=${userId} AND n.id=${id} AND (${visible})
      FOR UPDATE
    ), marked AS (
      UPDATE ${table} n SET "readAt"=${now}
      FROM target t WHERE n.id=t.id AND t."readAt" IS NULL
    )
    SELECT EXISTS(SELECT FROM target) AS success
  `;
  return row.success;
}
