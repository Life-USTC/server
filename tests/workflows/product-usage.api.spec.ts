import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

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

test("late activity fills the correct Shanghai day and a deletion prevents its return", async () => {
  const { maintainAccountActivity, storeAccountActivity } = await import(
    "@/lib/metrics/account-activity-consumer"
  );
  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const db = worker.env.OBSERVABILITY_DB;
  const accountKey = randomBytes(32).toString("hex");
  const messageId = randomUUID();
  const now = Date.now();
  const day = 86_400_000;
  const midnight = Math.floor((now + 28_800_000) / day) * day - 28_800_000;
  const activity = { type: "activity" as const, accountKey, occurredAt: now };
  const change = {
    type: "favorite.change" as const,
    messageId,
    kind: "section" as const,
    action: "add" as const,
    quantity: 2,
    occurredAt: now,
  };
  const countDays = () =>
    db
      .prepare(
        "SELECT count(*) AS n FROM account_activity_day WHERE account_key = ?",
      )
      .bind(accountKey)
      .first("n");
  try {
    await storeAccountActivity(db, [activity, change]);
    await storeAccountActivity(db, [
      { ...activity, occurredAt: midnight },
      { ...activity, occurredAt: midnight - 1 },
      { ...activity, occurredAt: midnight - 1 },
      { ...activity, occurredAt: midnight - 37 * day },
      change,
    ]);
    expect(await countDays()).toBe(3);
    expect(
      await db
        .prepare(
          "SELECT last_seen_at FROM account_activity WHERE account_key=?",
        )
        .bind(accountKey)
        .first("last_seen_at"),
    ).toBe(now);
    expect(
      await db
        .prepare(
          "SELECT sum(quantity) AS n FROM favorite_change WHERE message_id=?",
        )
        .bind(messageId)
        .first("n"),
    ).toBe(2);
    await maintainAccountActivity(db);
    expect(await countDays()).toBe(2);
    await storeAccountActivity(db, [
      activity,
      { type: "account.deleted", accountKey, occurredAt: now },
    ]);
    await storeAccountActivity(db, [activity]);
    expect(await countDays()).toBe(0);
    expect(
      await db
        .prepare("SELECT deleted_at FROM account_activity WHERE account_key=?")
        .bind(accountKey)
        .first("deleted_at"),
    ).toBe(now);
  } finally {
    await db.batch([
      db
        .prepare("DELETE FROM account_activity WHERE account_key=?")
        .bind(accountKey),
      db
        .prepare("DELETE FROM account_lifecycle WHERE account_key=?")
        .bind(accountKey),
      db
        .prepare("DELETE FROM favorite_change WHERE message_id=?")
        .bind(messageId),
    ]);
    await worker.dispose();
  }
});

test("bulk and repeated favorites count changed items and distinct owners across collections", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const usage = worker.env.OBSERVABILITY_DB;
  const db = new Client({ connectionString });
  await db.connect();
  const start = Date.now();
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
    expect(
      await usage
        .prepare("SELECT items, owners FROM favorite_snapshot WHERE kind='all'")
        .first(),
    ).toEqual({ items: before.items + 5, owners: before.owners + 1 });
    expect(
      await usage
        .prepare(
          "SELECT items, owners FROM favorite_snapshot WHERE kind='organizer'",
        )
        .first(),
    ).toEqual({ items: 2, owners: 1 });
    for (const path of [eventPath, organizerPath, schoolPath]) {
      for (let attempt = 0; attempt < 2; attempt++)
        await expect(
          await request.put(path, { data: { subscribed: false } }),
        ).toBeOK();
    }
    await expect(
      await request.post(batch, { data: { action: "remove", sectionIds } }),
    ).toBeOK();
    await expect
      .poll(
        async () =>
          (
            await usage
              .prepare(`
      SELECT kind, sum(CASE WHEN action='add' THEN quantity ELSE 0 END) AS added,
        sum(CASE WHEN action='remove' THEN quantity ELSE 0 END) AS removed, count(*) AS changes
      FROM favorite_change WHERE occurred_at >= ? GROUP BY kind ORDER BY kind
    `)
              .bind(start)
              .all()
          ).results,
        { timeout: 10000 },
      )
      .toEqual([
        { kind: "event", added: 1, removed: 1, changes: 2 },
        { kind: "organizer", added: 2, removed: 2, changes: 4 },
        { kind: "section", added: 2, removed: 2, changes: 2 },
      ]);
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
    await usage
      .prepare("DELETE FROM favorite_change WHERE occurred_at >= ?")
      .bind(start)
      .run();
    await worker.dispose();
  }
});
