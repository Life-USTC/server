import { maintenancePrisma } from "@/lib/db/maintenance-prisma";
import { writeFavoriteSnapshotAnalytics } from "./analytics-engine";

export async function refreshFavoriteSnapshot() {
  const rows = await maintenancePrisma.$queryRaw<
    { kind: string; items: bigint; owners: bigint }[]
  >`SELECT kind, items, owners FROM public.favorite_usage()`;
  writeFavoriteSnapshotAnalytics(rows);
  return { collections: rows.length };
}
