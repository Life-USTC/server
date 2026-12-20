import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const rules = "/api/workspace/reminders";
const preferences = "/api/workspace/notification-preferences";
const inbox = "/api/workspace/notifications";
const delivery = `${inbox}/qq`;
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

test("a private reminder has one occurrence across retries and simultaneous inbox and QQ refreshes", async ({
  request,
  baseURL,
  playwright,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  for (const path of [rules, preferences, delivery])
    expect((await request.get(path)).status()).toBe(401);
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  await expect(
    await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const spec = {
    text: "周报 · 私人",
    frequency: "weekly",
    weekday: 1,
    timezone: "Asia/Shanghai",
    timeOfDay: "09:15",
    endDate: null,
    paused: false,
  };
  const data = { ...spec, requestId: randomUUID() };
  await db.connect();
  try {
    const first = await request.get(preferences);
    await expect(first).toBeOK();
    expect(first.headers()["cache-control"]).toContain("no-store");
    expect((await first.json()).channels).toMatchObject([
      {
        channel: "inbox",
        categories: [
          "class",
          "exam",
          "homework",
          "todo",
          "young",
          "changes",
          "recurring",
        ],
        version: 0,
      },
      {
        channel: "qq",
        categories: ["class", "exam", "homework", "todo", "young"],
        version: 0,
        changesSince: null,
      },
      { channel: "ios", categories: [], version: 0 },
    ]);
    for (const invalid of [
      { text: "  " },
      { frequency: "daily" },
      { weekday: 7 },
      { timeOfDay: "24:00" },
      { timezone: "Mars/Test" },
      { endDate: "2020-01-01" },
      { endDate: "2027-02-29" },
    ]) {
      expect(
        (await request.post(rules, { data: { ...data, ...invalid } })).status(),
      ).toBe(400);
    }
    const attempts = await Promise.all([
      request.post(rules, { data }),
      request.post(rules, { data }),
    ]);
    for (const response of attempts) await expect(response).toBeOK();
    const saved = await attempts[0].json();
    expect(saved).toMatchObject({
      ...spec,
      id: expect.any(Number),
      version: 1,
    });
    expect(saved.nextAt).toMatch(/T01:15:00\.000Z$/);
    expect(new Date(saved.nextAt).getUTCDay()).toBe(1);
    expect(await attempts[1].json()).toEqual(saved);
    expect(
      (
        await request.post(rules, { data: { ...data, text: "unrelated" } })
      ).status(),
    ).toBe(409);
    const path = `${rules}/${saved.id}`;
    expect(
      (await other.put(path, { data: { ...spec, version: 1 } })).status(),
    ).toBe(404);
    expect((await other.delete(`${path}?version=1`)).status()).toBe(404);
    expect(
      (
        await request.put(path, {
          data: { ...spec, version: 1 },
          headers: { "x-life-expected-viewer": "other" },
        })
      ).status(),
    ).toBe(409);
    const qq = {
      channel: "qq",
      categories: ["recurring", "changes"],
      version: 0,
    };
    const writes = await Promise.all([
      request.put(preferences, { data: qq }),
      request.put(preferences, { data: qq }),
    ]);
    expect(writes.map((r) => r.status()).sort()).toEqual([200, 409]);
    const enabled = await writes.find((r) => r.ok())?.json();
    expect(enabled).toMatchObject({
      channel: "qq",
      changesSince: expect.any(String),
      version: 1,
    });
    const updated = await request.put(preferences, {
      data: { ...qq, categories: ["changes", "recurring", "exam"], version: 1 },
    });
    expect((await updated.json()).changesSince).toEqual(enabled.changesSince);
    const silent = { channel: "inbox", categories: [], version: 0 };
    await expect(await request.put(preferences, { data: silent })).toBeOK();
    await db.query(
      'UPDATE "WorkspaceReminder" SET "nextAt"=now()-interval \'10 seconds\' WHERE id=$1',
      [saved.id],
    );
    const [hidden, push, also] = await Promise.all([
      request.get(inbox),
      request.get(delivery),
      request.get(delivery),
    ]);
    for (const response of [hidden, push, also])
      await expect(response).toBeOK();
    expect((await hidden.json()).pagination.total).toBe(0);
    const pending = await push.json();
    expect(pending.nextReminderAt).toEqual(saved.nextAt);
    expect(pending.data).toContainEqual(
      expect.objectContaining({
        kind: "recurring",
        href: "/workspace/reminders",
        title: spec.text,
        readAt: null,
      }),
    );
    expect(await also.json()).toEqual(pending);
    const occurrence = pending.data.find(
      (n: { kind: string }) => n.kind === "recurring",
    );
    expect(occurrence.id).toMatch(/^reminder:/);
    expect(
      (
        await db.query(
          'SELECT id FROM "WorkspaceReminderOccurrence" WHERE "reminderId"=$1',
          [saved.id],
        )
      ).rowCount,
    ).toBe(1);
    await expect(
      await request.put(preferences, {
        data: { ...silent, categories: ["recurring"], version: 1 },
      }),
    ).toBeOK();
    expect((await (await request.get(inbox)).json()).data).toMatchObject([
      { id: occurrence.id, readAt: null },
    ]);
    expect((await (await other.get(rules)).json()).data).not.toContainEqual(
      expect.objectContaining({ id: saved.id }),
    );
    const receipt = `${inbox}/${encodeURIComponent(occurrence.id)}/read`;
    expect((await other.post(receipt)).status()).toBe(404);
    await expect(await request.post(receipt)).toBeOK();
    expect(
      (await (await request.get(delivery)).json()).data,
    ).not.toContainEqual(expect.objectContaining({ id: occurrence.id }));
    const pause = await request.put(path, {
      data: { ...spec, paused: true, version: 1 },
    });
    await expect(pause).toBeOK();
    expect(await pause.json()).toMatchObject({
      version: 2,
      paused: true,
      nextAt: null,
    });
    expect((await request.delete(`${path}?version=1`)).status()).toBe(409);
    const resume = await request.put(path, {
      data: { ...spec, frequency: "daily", weekday: null, version: 2 },
    });
    await expect(resume).toBeOK();
    expect(await resume.json()).toMatchObject({
      frequency: "daily",
      weekday: null,
      version: 3,
      paused: false,
      nextAt: expect.any(String),
    });
    await expect(await request.delete(`${path}?version=3`)).toBeOK();
    expect((await (await request.get(inbox)).json()).data).toHaveLength(0);
    expect(
      (
        await db.query(
          'SELECT id FROM "WorkspaceReminderOccurrence" WHERE "reminderId"=$1',
          [saved.id],
        )
      ).rowCount,
    ).toBe(0);
  } finally {
    await db.query(
      'DELETE FROM "WorkspaceReminder" WHERE "userId"=$1 AND "requestId"=$2',
      [user.id, data.requestId],
    );
    await db.query('DELETE FROM "NotificationPreference" WHERE "userId"=$1', [
      user.id,
    ]);
    await other.dispose();
    await db.end();
  }
});

test("a seasonal IANA link survives a create retry and a daylight transition", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const data = {
    requestId: randomUUID(),
    text: "Seasonal clock",
    frequency: "daily",
    weekday: null,
    timezone: "CET",
    timeOfDay: "02:30",
    endDate: null,
    paused: false,
  };
  await db.connect();
  try {
    const created = await request.post(rules, { data });
    await expect(created).toBeOK();
    const rule = await created.json();
    expect(rule).toMatchObject({ timezone: "CET", version: 1 });
    expect(await (await request.post(rules, { data })).json()).toEqual(rule);

    await db.query("BEGIN");
    await db.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await db.query("SET LOCAL ROLE life_ustc_runtime");
    await db.query(
      `UPDATE "WorkspaceReminder" SET "nextAt"='2026-03-28 01:30' WHERE id=$1`,
      [rule.id],
    );
    await db.query(
      "SELECT public.refresh_personal_reminders('2026-03-28 01:30')",
    );
    const { rows } = await db.query(
      `SELECT timezone, "nextAt"::text FROM "WorkspaceReminder" WHERE id=$1`,
      [rule.id],
    );
    expect(rows).toEqual([{ timezone: "CET", nextAt: "2026-03-30 00:30:00" }]);
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      'DELETE FROM "WorkspaceReminder" WHERE "userId"=$1 AND "requestId"=$2',
      [user.id, data.requestId],
    );
    await db.end();
  }
});

test("PostgreSQL resolves local-clock gaps, folds and inclusive end dates, and keeps the sweep out of personal content", async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query("BEGIN");
    const { rows } = await db.query(`SELECT
      public.next_workspace_reminder(NULL,'02:30','America/New_York',NULL,'2026-03-08')::text AS gap,
      public.next_workspace_reminder(NULL,'01:30','America/New_York',NULL,'2026-11-01')::text AS first,
      public.next_workspace_reminder(0,'01:30','America/New_York',NULL,'2026-11-01 05:31')::text AS fold,
      public.next_workspace_reminder(1,'00:15','Asia/Shanghai','2026-12-21','2026-12-20 16:00')::text AS inclusive,
      public.next_workspace_reminder(1,'00:15','Asia/Shanghai','2026-12-21','2026-12-20 16:15') AS ended,
      public.next_workspace_reminder(NULL,'09:00','MET',NULL,'2026-07-01')::text AS summer,
      public.next_workspace_reminder(NULL,'09:00','WET',NULL,'2026-07-01')::text AS lisbon,
      public.next_workspace_reminder(NULL,'03:30','EET',NULL,'2026-10-25')::text AS athens,
      public.next_workspace_reminder(NULL,'02:30','CET',NULL,'2026-10-25 00:31')::text AS brussels,
      has_table_privilege('life_ustc_maintenance_runtime','"WorkspaceReminder"','SELECT') AS maintenance,
      has_table_privilege('life_ustc_importer','"WorkspaceReminderOccurrence"','SELECT') AS importer,
      has_column_privilege('life_ustc_function_owner','"WorkspaceReminder"','text','SELECT') AS content,
      has_function_privilege('life_ustc_runtime','public.list_due_reminder_recipients(text,integer,timestamp)','EXECUTE') AS discovery,
      has_function_privilege('life_ustc_maintenance_runtime','public.refresh_personal_reminders(timestamp)','EXECUTE') AS personal`);
    expect(rows[0]).toEqual({
      gap: "2026-03-09 06:30:00",
      first: "2026-11-01 05:30:00",
      fold: "2026-11-08 06:30:00",
      inclusive: "2026-12-20 16:15:00",
      ended: null,
      summer: "2026-07-01 07:00:00",
      lisbon: "2026-07-01 08:00:00",
      athens: "2026-10-25 00:30:00",
      brussels: "2026-10-26 01:30:00",
      maintenance: false,
      importer: false,
      content: false,
      discovery: false,
      personal: false,
    });
    await db.query(
      `SELECT set_config('app.user_id',id,true) FROM "User" WHERE email='dev-user@debug.local'`,
    );
    await db.query("SET LOCAL ROLE life_ustc_runtime");
    const {
      rows: [{ id }],
    } =
      await db.query(`INSERT INTO "WorkspaceReminder" ("userId",text,frequency,"timeOfDay",timezone)
      VALUES (current_setting('app.user_id'),'Late tick','daily','08:30','Asia/Shanghai') RETURNING id`);
    await db.query(
      `UPDATE "WorkspaceReminder" SET "nextAt"='2026-02-01 00:30' WHERE id=$1`,
      [id],
    );
    await db.query("SET LOCAL ROLE life_ustc_maintenance_runtime");
    expect(
      (
        await db.query(
          `SELECT id FROM public.list_due_reminder_recipients(NULL,1,'2026-02-02 00:30') WHERE id=current_setting('app.user_id')`,
        )
      ).rowCount,
    ).toBe(1);
    await db.query("SET LOCAL ROLE life_ustc_runtime");
    for (const at of [
      "2026-02-02 00:35",
      "2026-02-03 00:34:59",
      "2026-02-03 00:34:59",
    ]) {
      await db.query("SELECT public.refresh_personal_reminders($1)", [at]);
    }
    expect(
      (
        await db.query(
          `SELECT "createdAt"::text FROM "WorkspaceReminderOccurrence" WHERE "reminderId"=$1`,
          [id],
        )
      ).rows,
    ).toEqual([{ createdAt: "2026-02-03 00:30:00" }]);
    await db.query("SELECT set_config('app.user_id','other',true)");
    for (const table of [
      "WorkspaceReminder",
      "WorkspaceReminderOccurrence",
      "NotificationPreference",
    ]) {
      expect((await db.query(`SELECT 1 FROM "${table}"`)).rowCount).toBe(0);
    }
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});

test("the one-minute Worker sweep persists a due rule once without an inbox read", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const owner = randomUUID();
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "User"(id,email,"updatedAt") VALUES ($1,$1||'@debug.local',now())`,
      [owner],
    );
    await db.query(
      `INSERT INTO "WorkspaceReminder" ("userId",text,frequency,"timeOfDay",timezone,paused)
      SELECT $1,'scheduled test','daily','10:30','Asia/Shanghai',paused FROM (VALUES (false),(true)) rules(paused)`,
      [owner],
    );
    await db.query(
      `UPDATE "WorkspaceReminder" SET "nextAt"=(now() AT TIME ZONE 'UTC')-interval '30 seconds'
      WHERE "userId"=$1 AND NOT paused`,
      [owner],
    );
    const sweep = () =>
      request.get("/__scheduled", { params: { cron: "* * * * *" } });
    for (const response of await Promise.all([sweep(), sweep()]))
      await expect(response).toBeOK();
    const result = await db.query(
      `SELECT paused,"nextAt">now() AS advanced,
      (SELECT count(*)::int FROM "WorkspaceReminderOccurrence" o WHERE o."reminderId"=r.id) AS occurrences
      FROM "WorkspaceReminder" r WHERE r."userId"=$1 ORDER BY paused`,
      [owner],
    );
    expect(result.rows).toEqual([
      { paused: false, advanced: true, occurrences: 1 },
      { paused: true, advanced: null, occurrences: 0 },
    ]);
  } finally {
    await db.query('DELETE FROM "User" WHERE id=$1', [owner]);
    await db.end();
  }
});

test("inbox, badge and first receipts agree on the recurring history window", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const id = randomUUID();
  const receipt = (key: string) =>
    request.post(`${inbox}/${encodeURIComponent(key)}/read`);
  const unread = async () => {
    const response = await request.get("/_internal/shell-bootstrap");
    await expect(response).toBeOK();
    return (await response.json()).navigation.unreadActivityNotificationsCount;
  };
  await db.connect();
  try {
    // A paused rule retains its already-issued history. Only one of its
    // occurrences is inside the inbox window.
    await db.query(
      `WITH rule AS (
        INSERT INTO "WorkspaceReminder" ("userId",text,frequency,"timeOfDay",timezone,paused)
          VALUES ($1,$2,'daily','12:00','Asia/Shanghai',true) RETURNING *
      )
      INSERT INTO "WorkspaceReminderOccurrence" (id,"userId","reminderId",version,text,"createdAt")
        SELECT $2||suffix,rule."userId",rule.id,rule.version,rule.text,
          (now() AT TIME ZONE 'UTC')+hours*interval '1 hour'
        FROM rule CROSS JOIN (VALUES ('',-1),('-future',1),('-old',-721)) times(suffix,hours)`,
      [user.id, id],
    );
    await db.query(
      `INSERT INTO "CampusNotification" (id,"userId",kind,title,body,"bodyEn",href,"dedupeKey","sourceId")
        VALUES ($1,$2,'section_changed','Section','Room','Room','/',$1,$1)`,
      [id, user.id],
    );
    await db.query(
      `INSERT INTO "YoungNotification" (id,"userId",kind,title,body,"dedupeKey")
        VALUES ($1,$2,'event_changed','Activity','Room',$1)`,
      [id, user.id],
    );
    const page = await request.get(`${inbox}?unread=true`);
    await expect(page).toBeOK();
    const { data, pagination } = await page.json();
    const keys = [id, `campus:${id}`, `reminder:${id}`];
    expect(data.map((row: { id: string }) => row.id).sort()).toEqual(
      keys.sort(),
    );
    expect(pagination.total).toBe(3);
    expect(await unread()).toBe(3);
    for (const suffix of ["-future", "-old"]) {
      expect((await receipt(`reminder:${id}${suffix}`)).status()).toBe(404);
    }
    const receipts = async () =>
      (
        await db.query(
          `SELECT 'young' AS source, xmin::text, "readAt" FROM "YoungNotification" WHERE id=$1
         UNION ALL SELECT 'campus', xmin::text, "readAt" FROM "CampusNotification" WHERE id=$1
         UNION ALL SELECT 'personal', xmin::text, "readAt" FROM "WorkspaceReminderOccurrence" WHERE id=$1
         ORDER BY source`,
          [id],
        )
      ).rows;
    for (const key of keys) {
      const concurrent = await Promise.all([receipt(key), receipt(key)]);
      for (const response of concurrent) await expect(response).toBeOK();
    }
    const first = await receipts();
    expect(first).toHaveLength(3);
    for (const row of first) expect(row.readAt).toBeInstanceOf(Date);
    for (const key of keys) await expect(await receipt(key)).toBeOK();
    // xmin verifies that a retry did not rewrite the same timestamp.
    expect(await receipts()).toEqual(first);
    expect(await unread()).toBe(0);
    expect(
      await (await request.get(`${inbox}?unread=true`)).json(),
    ).toMatchObject({
      data: [],
      pagination: { total: 0 },
    });
  } finally {
    await db.query(
      'DELETE FROM "WorkspaceReminder" WHERE "userId"=$1 AND text=$2',
      [user.id, id],
    );
    await db.query('DELETE FROM "CampusNotification" WHERE id=$1', [id]);
    await db.query('DELETE FROM "YoungNotification" WHERE id=$1', [id]);
    await db.end();
  }
});
