import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { parseReminderCron } from "../../src/features/workspace/lib/reminder-cron";

const rules = "/api/workspace/reminders";
const variant = "application/vnd.life-ustc.reminders+json";
const headers = { Accept: variant, "Content-Type": variant };

test("cron selects calendar slots in the rule zone and recovers only the latest valid minute", async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(
      `SELECT set_config('app.user_id',id,true) FROM "User" WHERE email='dev-user@debug.local'`,
    );
    await db.query("SET LOCAL ROLE life_ustc_runtime");
    const next = async (
      expression: string,
      start: string,
      expected: string | null,
      zone = "Asia/Shanghai",
      end?: string,
    ) => {
      const input = parseReminderCron(expression);
      expect(input).not.toBeNull();
      const { rows } = await db.query(
        "SELECT public.workspace_cron_occurrence($1::jsonb,$2,$3::date,$4::timestamp)::text AS instant",
        [input, zone, end, start],
      );
      expect(rows[0].instant, expression).toBe(expected);
    };
    await next("30 8 * * 1-5", "2026-12-18 00:30", "2026-12-21 00:30:00");
    await next(
      "*/15 8-17/2 * JAN,MAR MON-FRI",
      "2026-01-02 00:45",
      "2026-01-02 02:00:00",
    );
    await next("0 0 * * 7", "2026-12-18 17:00", "2026-12-19 16:00:00");
    await next("0 8 1 * mon", "2026-12-01 00:00", "2026-12-07 00:00:00");
    await next("0 8 1 * mon", "2026-12-30 00:00", "2027-01-01 00:00:00");
    await next("0 0 29 feb *", "2096-02-29", "2104-02-28 16:00:00");
    await next("0 0 29 FEB */7", "2032-03-01", "2060-02-28 16:00:00");
    await next(
      "30 2 * * *",
      "2026-03-08",
      "2026-03-09 06:30:00",
      "America/New_York",
    );
    await next(
      "30 1 * * *",
      "2026-11-01",
      "2026-11-01 05:30:00",
      "America/New_York",
    );
    await next(
      "30 1 * * *",
      "2026-11-01 05:31",
      "2026-11-02 06:30:00",
      "America/New_York",
    );
    await next(
      "15 0 * * *",
      "2026-12-20 16:00",
      "2026-12-20 16:15:00",
      "Asia/Shanghai",
      "2026-12-21",
    );
    await next(
      "15 0 * * *",
      "2026-12-20 16:15",
      null,
      "Asia/Shanghai",
      "2026-12-21",
    );
    await next("0 9 * * *", "2026-07-01", "2026-07-01 07:00:00", "MET");
    const {
      rows: [{ id }],
    } = await db.query(
      `INSERT INTO "WorkspaceReminder"("userId",text,frequency,"timeOfDay",timezone,cron)
      VALUES(current_setting('app.user_id'),'minute','cron','00:00','Asia/Shanghai',$1) RETURNING id`,
      [parseReminderCron("* * * * *")],
    );
    await db.query(
      `UPDATE "WorkspaceReminder" SET "nextAt"='2026-01-03 01:00' WHERE id=$1`,
      [id],
    );
    for (const at of [
      "2026-01-04 01:03:28",
      "2026-01-04 01:03:59",
      "2026-01-04 01:04:00",
    ]) {
      await db.query("SELECT public.refresh_personal_reminders($1)", [at]);
    }
    expect(
      (
        await db.query(
          `SELECT "createdAt"::text AS slot FROM "WorkspaceReminderOccurrence" WHERE "reminderId"=$1 ORDER BY 1`,
          [id],
        )
      ).rows,
    ).toEqual([
      { slot: "2026-01-04 01:03:00" },
      { slot: "2026-01-04 01:04:00" },
    ]);
    expect(
      (
        await db.query(
          `SELECT "nextAt"::text AS slot FROM "WorkspaceReminder" WHERE id=$1`,
          [id],
        )
      ).rows[0].slot,
    ).toBe("2026-01-04 01:05:00");
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});

test("the owner manages cron rules without changing legacy lists or schedules", async ({
  request,
  playwright,
  baseURL,
}) => {
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const spec = {
    text: "Workday standup",
    frequency: "cron",
    weekday: null,
    cronExpression: "30 8,17 * * MON-FRI",
    timezone: "Asia/Shanghai",
    endDate: null,
    paused: false,
  };
  const input = { ...spec, requestId: randomUUID() };
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    expect((await request.post(rules, { headers, data: input })).status()).toBe(
      401,
    );
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    for (const expr of [
      "* * * *",
      "0 0 9 * * *",
      "60 9 * * *",
      "*/0 9 * * *",
      "30 15-8 * * *",
      "0 9 31 2 *",
      "0 9 * * 8",
      "@daily",
      "0 9 * * 1,,3",
      "0 2 * * FUNDAY",
      "0 9 * * 2\n",
      "1".repeat(260),
    ]) {
      const saved = await request.post(rules, {
        headers,
        data: { ...input, cronExpression: expr },
      });
      expect(saved.status(), expr).toBe(400);
    }
    expect((await request.post(rules, { data: input })).status()).toBe(400);
    const response = await request.post(rules, { headers, data: input });
    await expect(response).toBeOK();
    expect(response.headers()["content-type"]).toContain(variant);
    const created = await response.json();
    expect(created).toMatchObject({
      ...spec,
      timeOfDay: "08:30",
      version: 1,
      nextAt: expect.any(String),
    });
    expect(
      await (await request.post(rules, { headers, data: input })).json(),
    ).toEqual(created);
    expect(
      (
        await request.post(rules, {
          headers,
          data: { ...input, cronExpression: "0 8 * * 1" },
        })
      ).status(),
    ).toBe(409);
    const path = `${rules}/${created.id}`;
    expect(
      (await (await request.get(rules, { headers })).json()).data,
    ).toContainEqual(created);
    expect((await (await request.get(rules)).json()).data).not.toContainEqual(
      created,
    );
    expect(
      (await (await other.get(rules, { headers })).json()).data,
    ).not.toContainEqual(created);
    const pause = { ...spec, paused: true, version: 1 };
    expect((await other.put(path, { headers, data: pause })).status()).toBe(
      404,
    );
    expect((await request.delete(`${path}?version=1`)).status()).toBe(404);
    const paused = await request.put(path, { headers, data: pause });
    await expect(paused).toBeOK();
    expect(await paused.json()).toMatchObject({
      version: 2,
      cronExpression: spec.cronExpression,
      paused: true,
      nextAt: null,
    });
    expect((await request.put(path, { headers, data: pause })).status()).toBe(
      409,
    );
    const resumed = await request.put(path, {
      headers,
      data: { ...spec, version: 2, cronExpression: "*/20 7-15 * * 1-5" },
    });
    await expect(resumed).toBeOK();
    expect(await resumed.json()).toMatchObject({
      version: 3,
      paused: false,
      timeOfDay: "07:00",
      nextAt: expect.any(String),
    });
    const daily = await request.put(path, {
      headers,
      data: {
        ...spec,
        frequency: "daily",
        timeOfDay: "09:15",
        cronExpression: undefined,
        version: 3,
      },
    });
    await expect(daily).toBeOK();
    const edited = await daily.json();
    expect(edited).not.toHaveProperty("cronExpression");
    expect((await (await request.get(rules)).json()).data).toContainEqual(
      edited,
    );
    await expect(
      await request.delete(`${path}?version=4`, { headers }),
    ).toBeOK();
  } finally {
    await db.query('DELETE FROM "WorkspaceReminder" WHERE "requestId"=$1', [
      input.requestId,
    ]);
    await db.end();
    await other.dispose();
  }
});
