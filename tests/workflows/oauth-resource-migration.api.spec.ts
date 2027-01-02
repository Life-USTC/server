import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { openDatabase } from "./setup";

const readWrite = (features: string[]) =>
  features.flatMap((feature) => [`${feature}:read`, `${feature}:write`]);

// The original July 2026 seed predates client activity and private calendar feeds.
const initialScopes = [
  "openid",
  "profile",
  "email",
  "offline_access",
  ...readWrite([
    "account.profile",
    "catalog.bus",
    "catalog.course",
    "catalog.exam",
    "catalog.link",
    "catalog.schedule",
    "catalog.section",
    "catalog.teacher",
    "community.comment",
    "community.description",
    "community.section-homework",
    "community.user",
    "workspace.bus-preferences",
    "workspace.calendar",
    "workspace.exam",
    "workspace.homework",
    "workspace.link-pin",
    "workspace.overview",
    "workspace.schedule",
    "workspace.subscription",
    "workspace.todo",
    "workspace.upload",
    "admin",
  ]),
];

// This migration targets the December policy, even after new features ship.
const upgradedScopes = [
  ...initialScopes.filter((scope) => scope !== "catalog.bus:write"),
  "account.client-activity:read",
  "workspace.calendar-feed:read",
  ...readWrite([
    "workspace.saved-item",
    "workspace.young-subscription",
    "workspace.notification",
    "workspace.notification-preference",
    "workspace.notice-keyword",
    "workspace.reminder",
    "workspace.young-notification",
  ]),
].sort();

test("upgrade only the original OAuth resource defaults, once", async () => {
  const migration = await readFile(
    "prisma/migrations/20270102102000_restore_initial_oauth_resource_scopes/migration.sql",
    "utf8",
  );
  const db = await openDatabase();
  try {
    await db.query("BEGIN");
    const host = `${crypto.randomUUID()}.example.test`;
    const insert = async (url: string, scopes = initialScopes, version = 1) => {
      await db.query(
        `INSERT INTO "oauthResource" (id, identifier, name, "allowedScopes", "policyVersion")
         VALUES ($1, $1, $1, $2, $3)`,
        [url, scopes, version],
      );
    };
    const defaults = ["auth", "mcp", "graphql"].map(
      (path) => `https://${host}/api/${path}`,
    );
    for (const url of defaults) await insert(url);
    await db.query(
      `UPDATE "oauthResource" SET "customClaims" = '"null"', metadata = '"null"'
       WHERE identifier = $1`,
      [defaults[1]],
    );
    await insert(`https://${host}/other/api/auth`);
    await insert(`https://${host}/api/other`);
    await insert(`https://custom.${host}/api/auth`, initialScopes.slice(0, -1));
    await insert(`https://versioned.${host}/api/auth`, initialScopes, 2);
    const customized = `https://ttl.${host}/api/auth`;
    await insert(customized);
    await db.query(
      `UPDATE "oauthResource" SET "accessTokenTtl" = 600 WHERE identifier = $1`,
      [customized],
    );

    const result = await db.query(migration);
    expect(result.rowCount).toBe(3);
    const { rows } = await db.query(
      `SELECT "allowedScopes" FROM "oauthResource"
       WHERE identifier = ANY($1::text[])`,
      [defaults],
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.allowedScopes.sort()).toEqual(upgradedScopes);
    }
    expect((await db.query(migration)).rowCount).toBe(0);
  } finally {
    await db.query("ROLLBACK").finally(() => db.end());
  }
});
