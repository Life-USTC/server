import { maintenancePrisma } from "@/lib/db/maintenance-prisma";
import {
  type ActivityDatabase,
  commitUsageBatch,
} from "./account-activity-consumer";

/** One read-only aggregate. Never grant the exporter access to owner rows. */
export async function refreshFavoriteSnapshot(database: ActivityDatabase) {
  const observedAt = Date.now();
  const rows = await maintenancePrisma.$queryRaw<
    { kind: string; items: bigint; owners: bigint }[]
  >`SELECT kind, items, owners FROM public.favorite_usage()`;
  if (rows.length !== 4) throw new Error("Incomplete favorite snapshot");

  await commitUsageBatch(database, [
    database
      .prepare(`
      INSERT INTO usage_collection (id, started_at) VALUES (1, ?)
      ON CONFLICT (id) DO NOTHING
    `)
      .bind(observedAt),
    ...rows.map(({ kind, items, owners }) =>
      database
        .prepare(`
        INSERT INTO favorite_snapshot (kind, items, owners, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (kind) DO UPDATE SET
          items = excluded.items, owners = excluded.owners, updated_at = excluded.updated_at
        WHERE excluded.updated_at > favorite_snapshot.updated_at
      `)
        .bind(kind, Number(items), Number(owners), observedAt),
    ),
  ]);
  return { collections: rows.length };
}
