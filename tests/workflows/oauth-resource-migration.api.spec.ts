import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { OAUTH_PROVIDER_SCOPES } from "@/lib/oauth/scope-registry";
import { openDatabase } from "./setup";

const readWrite = (features: string[]) =>
  features.flatMap((feature) => [`${feature}:read`, `${feature}:write`]);

// v1.99.0 briefly included the publication crawler. July shipped without
// that client, activity or calendar feeds. Preserve the original order.
const crawlerScopes = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "account.client-activity:read",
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
  ]),
  "workspace.calendar-feed:read",
  ...readWrite([
    "workspace.exam",
    "workspace.homework",
    "workspace.link-pin",
    "workspace.overview",
    "workspace.schedule",
    "workspace.subscription",
    "workspace.todo",
    "workspace.upload",
    "publication.ingest",
    "admin",
  ]),
];

const initialScopes = crawlerScopes.filter(
  (scope) =>
    scope !== "account.client-activity:read" &&
    scope !== "workspace.calendar-feed:read" &&
    !scope.startsWith("publication.ingest:"),
);

test("upgraded OAuth defaults match a fresh installation without changing custom policies", async () => {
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
    const crawler = `https://crawler.${host}/api/auth`;
    await insert(crawler, crawlerScopes);
    defaults.push(crawler);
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

    // Replay subsequent scope migrations here when the provider vocabulary changes.
    for (const name of [
      "20270102102000_restore_initial_oauth_resource_scopes",
    ]) {
      const sql = await readFile(
        `prisma/migrations/${name}/migration.sql`,
        "utf8",
      );
      expect((await db.query(sql)).rowCount).toBe(defaults.length);
      expect((await db.query(sql)).rowCount).toBe(0);
    }
    const { rows } = await db.query(
      `SELECT "allowedScopes" FROM "oauthResource"
       WHERE identifier = ANY($1::text[])`,
      [defaults],
    );
    expect(rows).toHaveLength(defaults.length);
    for (const row of rows) {
      expect(row.allowedScopes).toEqual(OAUTH_PROVIDER_SCOPES);
    }
  } finally {
    await db.query("ROLLBACK").finally(() => db.end());
  }
});
