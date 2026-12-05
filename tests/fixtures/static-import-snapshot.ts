/// <reference path="../../src/static-loader/bun-sqlite.d.ts" />
import { Database } from "bun:sqlite";
import { createStaticSnapshot } from "./static-loader-snapshot";

export type StaticImportSnapshot = {
  metadata: Record<string, string>;
  tables: Record<string, Record<string, string | number | boolean | null>[]>;
};

export function prepareSnapshot(
  input: StaticImportSnapshot,
  snapshotPath: string,
) {
  createStaticSnapshot(snapshotPath);
  const snapshot = new Database(snapshotPath);
  try {
    snapshot.run("BEGIN");
    const tables = snapshot
      .query("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as { name: string }[];
    const identifier = (value: string) => `"${value.replaceAll('"', '""')}"`;
    for (const { name } of tables)
      snapshot.run(`DELETE FROM ${identifier(name)}`);
    const values: StaticImportSnapshot["tables"] = {
      ...input.tables,
      metadata: Object.entries(input.metadata).map(([key, value]) => ({
        key,
        value,
      })),
    };
    for (const [table, rows] of Object.entries(values)) {
      if (rows.length === 0) continue;
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
      const insert = snapshot.prepare(
        `INSERT INTO ${identifier(table)} (${columns.map(identifier).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
      );
      for (const row of rows)
        insert.run(
          ...columns.map((column) => {
            const value = row[column];
            return typeof value === "boolean" ? Number(value) : (value ?? null);
          }),
        );
    }
    snapshot.run("COMMIT");
  } finally {
    snapshot.close();
  }
}
