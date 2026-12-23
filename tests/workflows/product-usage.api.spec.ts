import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("the analytics document disallows edge script injection", async ({
  request,
}) => {
  expect((await request.get("/metrics")).status()).toBe(404);
  const endpoint = "/_internal/web-analytics";
  const document = await request.get(endpoint);
  const head = await request.head(endpoint);
  for (const response of [document, head]) {
    const headers = response.headers();
    expect(response.status()).toBe(200);
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["cache-control"]).toContain("no-transform");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["content-security-policy"]).toContain(
      "script-src https://www.googletagmanager.com;",
    );
  }
  expect(await document.text()).not.toContain("<script");
  expect(await head.text()).toBe("");
});

test("foreground reports accept only a bounded duration without credentials or context", async ({
  request,
}) => {
  const endpoint = "/_internal/visit";
  const headers = { "x-life-visit-seconds": "7200" };
  const accepted = await request.post(endpoint, { headers });
  expect(accepted.status()).toBe(204);
  expect(accepted.headers()["cache-control"]).toContain("no-store");
  expect((await request.get(endpoint)).status()).toBe(405);
  for (const seconds of ["", "-1", "0", "3.5", "7201", "1e3"]) {
    expect(
      (
        await request.post(endpoint, {
          headers: { "x-life-visit-seconds": seconds },
        })
      ).status(),
    ).toBe(400);
  }
  expect(
    (await request.post(endpoint, { headers, data: "private" })).status(),
  ).toBe(400);
  expect(
    (await request.post(`${endpoint}?q=private`, { headers })).status(),
  ).toBe(400);
  for (const [name, value] of [
    ["origin", "https://example.org"],
    ["cookie", "a=private"],
    ["authorization", "Bearer private"],
  ]) {
    expect(
      (
        await request.post(endpoint, { headers: { ...headers, [name]: value } })
      ).status(),
    ).toBe(403);
  }
});

test("reach separates accounts and rotates at Shanghai month boundaries", async () => {
  const { accountReachPoint } = await import("@/lib/metrics/usage-points");
  const secret = randomBytes(32).toString("hex");
  const account = randomUUID();
  const midnight = Date.parse("2026-12-31T16:00:00.000Z");
  const before = accountReachPoint(secret, "active", account, midnight - 1);
  const previous = accountReachPoint(
    secret,
    "registered",
    account,
    midnight - 7 * 86400000,
  );
  const after = accountReachPoint(secret, "active", account, midnight);
  expect(before.indexes).toEqual(previous.indexes);
  expect(before.indexes).not.toEqual(after.indexes);
  expect(before.indexes).not.toEqual(
    accountReachPoint(secret, "active", randomUUID(), midnight - 1).indexes,
  );
  expect(before.indexes).not.toEqual(
    accountReachPoint(
      randomBytes(32).toString("hex"),
      "active",
      account,
      midnight - 1,
    ).indexes,
  );
  expect(before).toEqual({
    indexes: [expect.stringMatching(/^reach:[0-9a-f]{32}$/)],
    blobs: ["account_reach_v1", "active"],
    doubles: [midnight / 1000 - 1],
  });
  expect(JSON.stringify(before)).not.toContain(account);
  expect(JSON.stringify(before)).not.toContain(secret);
});

test("bulk and repeated favorites count changed items and distinct owners across collections", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const { favoriteSnapshotPoint } = await import("@/lib/metrics/usage-points");
  const db = new Client({ connectionString });
  await db.connect();
  const { rows: sections } = await db.query(
    'SELECT id FROM "Section" WHERE "retiredAt" IS NULL ORDER BY id LIMIT 2',
  );
  const sectionIds = sections.map(({ id }) => id);
  const {
    rows: [event],
  } = await db.query(
    'SELECT "youngId", "organizerId" FROM "YoungEvent" WHERE "organizerId" IS NOT NULL LIMIT 1',
  );
  const {
    rows: [school],
  } = await db.query(
    'SELECT "sourceId" FROM "YoungOrganization" ORDER BY "sourceId" LIMIT 1',
  );
  const batch = "/api/workspace/subscriptions/batch";
  const eventPath = `/api/workspace/young-event-subscriptions/${encodeURIComponent(event.youngId)}`;
  const organizerPath = `/api/workspace/young-organizer-subscriptions/${encodeURIComponent(event.organizerId)}`;
  const schoolId = `school:${encodeURIComponent(school.sourceId)}`;
  const schoolPath = `/api/workspace/young-organizer-subscriptions/${encodeURIComponent(schoolId)}`;
  const login = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  try {
    const grants = await db.query(`
      SELECT rolname FROM pg_roles WHERE rolname IN ('life_ustc_runtime', 'life_ustc_auth_runtime','life_ustc_maintenance_runtime')
      AND has_function_privilege(rolname, 'public.favorite_usage()', 'EXECUTE')`);
    expect(grants.rows).toEqual([{ rolname: "life_ustc_maintenance_runtime" }]);
    const before = (
      await db.query(
        "SELECT items::int, owners::int FROM public.favorite_usage() WHERE kind='all'",
      )
    ).rows[0];
    for (const reminder of [true, false]) {
      await expect(
        await request.post(batch, { data: { action: "add", sectionIds } }),
      ).toBeOK();
      await expect(
        await request.put(eventPath, {
          data: { subscribed: true, remindStart: reminder },
        }),
      ).toBeOK();
      for (const path of [organizerPath, schoolPath])
        await expect(
          await request.put(path, { data: { subscribed: true } }),
        ).toBeOK();
    }
    await expect(
      await request.get("/__scheduled", { params: { cron: "*/10 * * * *" } }),
    ).toBeOK();
    const snapshot = async () =>
      favoriteSnapshotPoint(
        (
          await db.query(
            "SELECT kind, items, owners FROM public.favorite_usage()",
          )
        ).rows,
      );
    const saved = await snapshot();
    expect(saved.indexes).toEqual(["favorite-snapshot"]);
    expect(saved.blobs).toEqual(["favorite_snapshot_v1"]);
    expect(saved.doubles.slice(0, 2)).toEqual([
      before.items + 5,
      before.owners + 1,
    ]);
    expect(saved.doubles.slice(6)).toEqual([2, 1]);
    for (const path of [eventPath, organizerPath, schoolPath]) {
      for (let attempt = 0; attempt < 2; attempt++)
        await expect(
          await request.put(path, { data: { subscribed: false } }),
        ).toBeOK();
    }
    await expect(
      await request.post(batch, { data: { action: "remove", sectionIds } }),
    ).toBeOK();
    const restored = await snapshot();
    expect(restored.doubles.slice(0, 2)).toEqual([before.items, before.owners]);
    expect(restored.doubles.slice(6)).toEqual([0, 0]);
  } finally {
    await db.query(
      'DELETE FROM "UserSectionSubscription" WHERE "userId"=$1 AND "sectionId"=ANY($2::int[])',
      [user.id, sectionIds],
    );
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "userId"=$1 AND "youngId"=$2',
      [user.id, event.youngId],
    );
    await db.query(
      'DELETE FROM "UserYoungOrganizerSubscription" WHERE "userId"=$1 AND "organizerId"=$2',
      [user.id, event.organizerId],
    );
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "userId"=$1 AND "sourceId"=$2',
      [user.id, school.sourceId],
    );
    await db.end();
  }
});
