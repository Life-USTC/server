import { maintenancePrisma } from "@/lib/db/maintenance-prisma";
import {
  type ActivityDatabase,
  storeAccountActivity,
} from "@/lib/metrics/account-activity-consumer";

export async function replayAccountActivityDeletions(
  database: ActivityDatabase,
) {
  const pending =
    await maintenancePrisma.accountActivityDeletionOutbox.findMany({
      orderBy: [{ occurredAt: "asc" }, { accountKey: "asc" }],
      take: 100,
    });
  if (!pending.length) return 0;

  await storeAccountActivity(
    database,
    pending.map(({ accountKey, occurredAt }) => ({
      type: "account.deleted",
      accountKey,
      occurredAt: occurredAt.getTime(),
    })),
  );
  // Replays are idempotent if another worker read the same rows or deletion
  // of the delivered outbox rows fails after the D1 commit.
  await maintenancePrisma.accountActivityDeletionOutbox.deleteMany({
    where: { accountKey: { in: pending.map(({ accountKey }) => accountKey) } },
  });
  return pending.length;
}
