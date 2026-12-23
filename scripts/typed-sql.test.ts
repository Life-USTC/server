import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeModule, syncTypedSql } from "./typed-sql";

test("offline TypedSQL checks inputs and restores both clients", async () => {
  const root = await mkdtemp(join(tmpdir(), "typed-sql-"));
  const source = `${root}/prisma/sql/example.sql`;
  const worker = `${root}/src/generated/prisma/sql/example.ts`;
  const node = `${root}/src/generated/prisma-node/sql/example.ts`;
  const code =
    'import * as runtime from "@prisma/client/runtime/wasm-compiler-edge"\n';
  try {
    await Bun.write(source, "SELECT 1");
    await Bun.write(worker, code);
    await Bun.write(node, nodeModule(code));
    await syncTypedSql("schema", "generate", root);
    await syncTypedSql("schema", "check", root);
    await rm(worker);
    await rm(node);
    await syncTypedSql("schema", "offline", root);
    expect(await Bun.file(worker).text()).toEndWith(code);
    expect(await Bun.file(node).text()).toContain(
      '"@prisma/client/runtime/client"',
    );
    await expect(syncTypedSql("new schema", "offline", root)).rejects.toThrow(
      "schema changed",
    );
    await Bun.write(source, "SELECT 2");
    await expect(syncTypedSql("schema", "offline", root)).rejects.toThrow(
      "Stale example.ts",
    );
    await Bun.write(worker, code);
    await Bun.write(node, code);
    await expect(syncTypedSql("schema", "check", root)).rejects.toThrow(
      "runtimes disagree",
    );
    expect(() => nodeModule("changed generator")).toThrow("runtime import");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
