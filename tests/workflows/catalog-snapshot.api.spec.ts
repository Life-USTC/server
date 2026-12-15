import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("the public snapshot follows only committed global catalog imports", async ({
  request,
}) => {
  const path = "/api/catalog/snapshot";
  const readSnapshot = async () => {
    const response = await request.get(path);
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["cache-tag"]).toBeUndefined();
    expect(response.headers()["cloudflare-cdn-cache-control"]).toBe("no-store");
    return response.json();
  };
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const pending = `purge:catalog:${crypto.randomUUID()}`;
  const first = randomBytes(32).toString("hex");
  const next = randomBytes(32).toString("hex");
  const insert = `INSERT INTO "StaticImportState"
    (id, "snapshotSha256", "snapshotGeneratedAt", "transformRevision", "updatedAt")
    VALUES ($1, $2, '2026-12-14 23:59:59.999', 2, now())`;
  await db.connect();
  try {
    await db.query(insert, [pending, next]);
    expect(await readSnapshot()).toEqual({ snapshot: null });
    await db.query(insert, ["global", first]);
    const initial = {
      snapshot: {
        sha256: first,
        generatedAt: "2026-12-14T23:59:59.999Z",
        youngSyncedAt: null,
      },
    };
    expect(await readSnapshot()).toEqual(initial);
    await db.query("BEGIN");
    try {
      await db.query(
        `UPDATE "StaticImportState" SET "snapshotSha256" = $1,
        "snapshotGeneratedAt" = '2026-12-15 01:22:15.842',
        "youngSyncedAt" = '2026-12-15 01:21:09.906' WHERE id = 'global'`,
        [next],
      );
      expect(await readSnapshot()).toEqual(initial);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
    expect(await readSnapshot()).toEqual({
      snapshot: {
        sha256: next,
        generatedAt: "2026-12-15T01:22:15.842Z",
        youngSyncedAt: "2026-12-15T01:21:09.906Z",
      },
    });
    expect(
      (await request.get(path, { params: { id: pending } })).status(),
    ).toBe(400);
    const contract = await request.get("/api/openapi");
    await expect(contract).toBeOK();
    expect((await contract.json()).paths[path].get.operationId).toBe(
      "getCatalogSnapshot",
    );
  } finally {
    await db
      .query(
        `DELETE FROM "StaticImportState"
       WHERE id = $1 OR (id = 'global' AND "snapshotSha256" IN ($2, $3))`,
        [pending, first, next],
      )
      .finally(() => db.end());
  }
});
