import type { SavedItemType } from "@/features/saved-items/lib/saved-target";
import { afterUserDbCommit } from "@/lib/db/rls-context";
import { writeFavoriteChangeAnalytics } from "./analytics-engine";

/** A rollback, no-op or preference edit must never be counted as an item change. */
export function recordFavoriteChange(
  kind: SavedItemType,
  action: "add" | "remove",
  quantity: number,
) {
  if (quantity > 0)
    afterUserDbCommit(() =>
      writeFavoriteChangeAnalytics(kind, action, quantity),
    );
}
