import { afterUserDbCommit } from "@/lib/db/rls-context";
import { writeFavoriteChangeAnalytics } from "./analytics-engine";

/** A rollback, no-op or preference edit must never be counted as an item change. */
export function recordFavoriteChange(
  kind: "section" | "event" | "organizer",
  action: "add" | "remove",
  quantity: number,
) {
  if (quantity > 0)
    afterUserDbCommit(() =>
      writeFavoriteChangeAnalytics(kind, action, quantity),
    );
}
