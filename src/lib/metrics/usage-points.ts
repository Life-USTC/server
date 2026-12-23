import { createHmac } from "node:crypto";
import {
  hasExplicitMcpToolScopes,
  isMcpWriteTool,
  isPublicMcpTool,
} from "@/lib/mcp/tool-scopes";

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

export type ToolExecutionOutcome =
  | "success"
  | "tool_error"
  | "handler_error"
  | "invalid_output";

export function mcpToolPoint(
  name: string,
  outcome: ToolExecutionOutcome,
  durationMs: number,
) {
  // Accept only registry names, never an untrusted tools/call parameter.
  if (!hasExplicitMcpToolScopes(name)) return;
  const access =
    name === "graphql_operation_run"
      ? "graphql"
      : isPublicMcpTool(name)
        ? "public_read"
        : isMcpWriteTool(name)
          ? "write"
          : "authorized_read";
  return {
    indexes: [`tool:${name}`],
    blobs: ["mcp_tool_v1", name, access, outcome],
    doubles: [durationMs],
  };
}

export type FavoriteUsageRow = {
  kind: string;
  items: bigint;
  owners: bigint;
  targets: bigint;
  courses: bigint;
};

// Retain the positions of the three original collections. A v2 point carries
// every kind from the same SQL statement, even if other snapshots are sampled.
const favoriteKinds = [
  "section",
  "event",
  "organizer",
  "course",
  "teacher",
  "publication",
  "room",
] as const;

export function favoriteSnapshotPoint(rows: readonly FavoriteUsageRow[]) {
  const byKind = new Map(rows.map((row) => [row.kind, row]));
  function requireRow(kind: string) {
    const row = byKind.get(kind);
    if (!row) throw new Error("Incomplete favorite snapshot");
    return row;
  }
  const all = requireRow("all");
  const kinds = favoriteKinds.map(requireRow);
  const totals = [all, ...kinds].flatMap((row) => [
    Number(row.items),
    Number(row.owners),
  ]);
  // The binding allows 20 doubles. Store the seven target counts as decimal
  // strings so a dropped second point cannot mix data from separate refreshes.
  return {
    indexes: ["favorite-snapshot"],
    blobs: ["favorite_snapshot_v2", ...kinds.map((row) => String(row.targets))],
    doubles: [
      ...totals,
      Number(requireRow("section").courses),
      Number(all.courses),
    ],
  };
}
