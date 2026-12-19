import { maintenancePrisma } from "@/lib/db/maintenance-prisma";
import {
  type ActivityDatabase,
  storeAccountActivity,
} from "@/lib/metrics/account-activity-consumer";

const BATCH_SIZE = 100;
// Preserve the previous hourly capacity of 100 rows per minute. Each batch
// commits independently so an interruption only repeats unfinished work.
const MAX_BATCHES_PER_RUN = 10;

export async function replayAccountActivityDeletions(
  database: ActivityDatabase,
) {
  let replayed = 0;
  for (let i = 0; i < MAX_BATCHES_PER_RUN; i++) {
    const count = await replayBatch(database);
    replayed += count;
    if (count < BATCH_SIZE) break;
  }
  return replayed;
}

async function replayBatch(database: ActivityDatabase) {
  const pending =
    await maintenancePrisma.accountActivityDeletionOutbox.findMany({
      orderBy: [{ occurredAt: "asc" }, { accountKey: "asc" }],
      take: BATCH_SIZE,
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
