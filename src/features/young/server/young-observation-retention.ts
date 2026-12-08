import type { Prisma } from "@/generated/prisma/client";

const BATCH_SIZE = 1000;
const MAX_BATCHES = 20;

export async function maintainYoungObservationRetention(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
) {
  let deleted = 0;
  for (let batch = 1; batch <= MAX_BATCHES; batch++) {
    const [result] = await db.$queryRaw<{ deleted: bigint }[]>`
      SELECT public.purge_expired_young_event_observations() AS deleted
    `;
    const count = Number(result.deleted);
    deleted += count;
    if (count < BATCH_SIZE) {
      return { youngObservationRowsDeleted: deleted };
    }
  }
  throw new Error("Young observation retention reached its batch limit");
}
