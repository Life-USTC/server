import { createHmac } from "node:crypto";

// Shanghai month is included in a domain separate from the retired D1 key.
// Use the observation time even if a streamed response finishes next month.
export function accountReachPoint(
  secret: string,
  kind: "active" | "registered",
  userId: string,
  occurredAt: number,
) {
  const month = new Date(occurredAt + 8 * 3_600_000).toISOString().slice(0, 7);
  const tag = createHmac("sha256", secret)
    .update(`life-ustc.reach.v1:${month}:${userId}`)
    .digest("hex")
    .slice(0, 32);
  return {
    indexes: [`reach:${tag}`],
    blobs: ["account_reach_v1", kind],
    doubles: [Math.floor(occurredAt / 1000)],
  };
}

// A single point prevents a missing or sampled refresh from mixing counts
// from different snapshots. Only the eight aggregate measures may leave SQL.
export function favoriteSnapshotPoint(
  rows: readonly { kind: string; items: bigint; owners: bigint }[],
) {
  const doubles = ["all", "section", "event", "organizer"].flatMap((kind) => {
    const row = rows.find((item) => item.kind === kind);
    if (!row) throw new Error("Incomplete favorite snapshot");
    return [Number(row.items), Number(row.owners)];
  });
  return {
    indexes: ["favorite-snapshot"],
    blobs: ["favorite_snapshot_v1"],
    doubles,
  };
}
