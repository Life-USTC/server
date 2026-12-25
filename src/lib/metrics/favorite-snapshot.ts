import { maintenancePrisma } from "@/lib/db/maintenance-prisma";
import { writeFavoriteSnapshotAnalytics } from "./analytics-engine";
import type { FavoriteUsageRow } from "./usage-points";

export async function refreshFavoriteSnapshot() {
  const rows = await maintenancePrisma.$queryRaw<
    FavoriteUsageRow[]
  >`SELECT kind, items, owners, targets, courses FROM public.favorite_object_usage()`;
  writeFavoriteSnapshotAnalytics(rows);
  return { collections: rows.length };
}
