import type { Prisma } from "@/generated/prisma/client";
import { activityTasks } from "../lib/activity-tasks";
import { type PublicItem, visibleStatementsSql } from "./items";

// Use the same grouping for a save from the directory and from any article.
export async function readActivityTasks(
  tx: Prisma.TransactionClient,
  occurrence: string,
  signup?: Date | null,
) {
  const rows = await tx.$queryRaw<PublicItem[]>`
    SELECT i.* FROM (${visibleStatementsSql()}) i
    WHERE i."revisionId" IN (
      SELECT "revisionId" FROM "CampusItem" WHERE occurrence=${occurrence} AND kind='activity'
    ) AND i.kind IN ('activity','deadline')
    ORDER BY i."revisionId", i.position`;
  const tasks = new Map<string, PublicItem>();
  for (const items of Map.groupBy(rows, (row) => row.revisionId).values()) {
    const activity = items.find(
      (i) => i.kind === "activity" && i.occurrence === occurrence,
    );
    if (!activity) continue;
    for (const task of activityTasks(items, activity, signup))
      tasks.set(task.occurrence, task);
  }
  return [...tasks.values()];
}
