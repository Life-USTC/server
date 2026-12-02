/// <reference path="../../src/static-loader/bun-sqlite.d.ts" />

import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";

const demoSnapshot = readFileSync(
  new URL("./static-loader-snapshot.sql", import.meta.url),
  "utf8",
);

export function createStaticSnapshot(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  rmSync(path, { force: true });
  const db = new Database(path, { create: true });
  try {
    db.exec(demoSnapshot);
  } finally {
    db.close();
  }
}
