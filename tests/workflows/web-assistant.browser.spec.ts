import { randomUUID } from "node:crypto";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

const path = "/assistant";

test("only the signed owner can confirm a proposal once or erase the private thread", async ({
  page,
  request,
  baseURL,
}) => {
  const {
    FUNCTION_OWNER_DATABASE_URL,
    DATABASE_URL,
    MAINTENANCE_DATABASE_URL,
  } = process.env;
  if (
    !FUNCTION_OWNER_DATABASE_URL ||
    !DATABASE_URL ||
    !MAINTENANCE_DATABASE_URL
  )
    throw Error("Missing isolated workflow roles");
  const db = new Client({ connectionString: FUNCTION_OWNER_DATABASE_URL });
  const runtime = new Client({ connectionString: DATABASE_URL });
  const cleanup = new Client({ connectionString: MAINTENANCE_DATABASE_URL });
  const client = page.request;
  const login = async (
    ctx: APIRequestContext,
    email: string,
    password: string,
  ) => {
    const r = await ctx.post("/api/auth/sign-in/email", {
      data: { email, password },
    });
    await expect(r).toBeOK();
    return (await r.json()).user.id as string;
  };
  const anon = await client.get(path, { maxRedirects: 0 });
  expect(anon.status()).toBe(303);
  expect(anon.headers().location).toContain(
    "/account/sign-in?callbackUrl=%2Fassistant",
  );
  expect(anon.headers()["cache-control"]).toContain("no-store");
  const owner = await login(
    client,
    "dev-user@debug.local",
    "dev-debug-password",
  );
  const other = await login(
    request,
    "dev-admin@debug.local",
    "dev-admin-password",
  );
  const threadId = randomUUID();
  let stateId = randomUUID();
  const title = `实验报名-${threadId.slice(0, 6)}`;
  const keyword = `创新实践${threadId.slice(0, 6)}`;
  const submit = (ctx: APIRequestContext, form: Record<string, string>) =>
    ctx.post(path, {
      headers: { origin: baseURL ?? "", Accept: "text/html" },
      form,
      maxRedirects: 0,
    });
  const save = (expectedUserId = owner) => ({
    action: "save",
    expectedUserId,
    threadId,
    stateId,
  });
  const preview = async (proposal: object, age = 0, personal = true) => {
    stateId = randomUUID();
    const turns = [
      {
        question: "稍后提醒我",
        answer: "请确认",
        sources: [],
        at: Date.now() - age,
        proposal,
        outcome: "pending",
        target: null,
      },
    ];
    await db.query(
      `INSERT INTO "UserAssistant"("userId","threadId","stateId",personal,turns,"expiresAt") VALUES ($1,$2,$3,$4,$5,now()+interval '1 day')
       ON CONFLICT ("userId") DO UPDATE SET "stateId"=excluded."stateId",turns=excluded.turns,personal=excluded.personal`,
      [owner, threadId, stateId, personal, JSON.stringify(turns)],
    );
  };
  const todo = { type: "todo", title, due: null };
  const topic = { type: "keyword", keyword };
  const count = async () =>
    (
      await db.query(
        'SELECT title FROM "Todo" WHERE "userId"=$1 AND title=$2',
        [owner, title],
      )
    ).rowCount;
  const articles = async () =>
    (
      await db.query(
        'SELECT keyword FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword=$2',
        [owner, keyword],
      )
    ).rowCount;
  await Promise.all([db.connect(), runtime.connect(), cleanup.connect()]);
  try {
    // No provider secret, key or external requests in CI. Exercise persisted
    // receipts from an earlier enabled run, including consent revocation.
    expect(
      (
        await submit(client, { expectedUserId: owner, action: "start" })
      ).status(),
    ).toBe(400);
    expect(
      (
        await submit(client, {
          expectedUserId: owner,
          action: "start",
          consent: "yes",
        })
      ).status(),
    ).toBe(409);
    await preview(todo);
    const screen = await client.get(path);
    expect(screen.headers()["cache-control"]).toContain("no-store");
    expect(await screen.text()).toContain(title);
    expect(await (await request.get(path)).text()).not.toContain(title);
    expect((await submit(request, save())).status()).toBe(409);
    expect((await submit(request, save(other))).status()).toBe(409);
    expect(
      (await submit(client, { ...save(), title: "替换提案" })).status(),
    ).toBe(400);
    expect(
      (await submit(client, { ...save(), stateId: randomUUID() })).status(),
    ).toBe(409);
    expect(await count()).toBe(0);
    await runtime.query("SELECT set_config('app.user_id',$1,false)", [other]);
    expect(
      (await runtime.query('SELECT turns FROM "UserAssistant"')).rowCount,
    ).toBe(0);
    await runtime.query("SELECT set_config('app.user_id',$1,false)", [owner]);
    expect(
      (await runtime.query('SELECT turns FROM "UserAssistant"')).rowCount,
    ).toBe(1);
    await expect(
      cleanup.query('SELECT turns FROM "UserAssistant"'),
    ).rejects.toMatchObject({ code: "42501" });
    await cleanup.query("SELECT set_config('app.user_id',$1,false)", [owner]);
    expect((await cleanup.query('DELETE FROM "UserAssistant"')).rowCount).toBe(
      0,
    );
    const race = await Promise.all([
      submit(client, save()),
      submit(client, save()),
    ]);
    expect(race.map((r) => r.status()).sort()).toEqual([303, 409]);
    expect(await count()).toBe(1);
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("link", { name: `已保存 · ${title}` }),
    ).toHaveAttribute("href", /^\/workspace\/todos#todo=/);
    await preview(topic, 11 * 60000);
    expect((await submit(client, save())).status()).toBe(409);
    await preview(topic, 0, false);
    expect((await submit(client, save())).status()).toBe(409);
    await preview(topic);
    await page.reload();
    await main.getByRole("button", { name: "不保存" }).click();
    await expect(main.getByText("未保存", { exact: true })).toBeVisible();
    expect(await articles()).toBe(0);
    await preview(topic);
    await page.reload();
    await main.getByRole("button", { name: "确认保存" }).click();
    await expect(
      main.getByRole("link", { name: `已保存 · ${keyword}` }),
    ).toHaveAttribute("href", "/workspace/notice-keywords");
    expect(await articles()).toBe(1);
    await main.getByRole("button", { name: "清空并退出" }).click();
    await main.getByRole("button", { name: "确认清空" }).click();
    await expect(main.getByRole("button", { name: "清空并退出" })).toHaveCount(
      0,
    );
    expect(
      (await runtime.query('SELECT turns FROM "UserAssistant"')).rowCount,
    ).toBe(0);
    expect(await articles()).toBe(1);
    expect(await count()).toBe(1);
    await preview(todo);
    await db.query(
      `UPDATE "UserAssistant" SET "expiresAt"=now()-interval '1 minute' WHERE "userId"=$1`,
      [owner],
    );
    expect(await (await client.get(path)).text()).not.toContain(title);
    expect((await submit(client, save())).status()).toBe(409);
    expect(
      (
        await cleanup.query(
          `DELETE FROM "UserAssistant" WHERE "expiresAt"<=statement_timestamp() AT TIME ZONE 'UTC'`,
        )
      ).rowCount,
    ).toBe(1);
  } finally {
    await db.query('DELETE FROM "UserAssistant" WHERE "threadId"=$1', [
      threadId,
    ]);
    await db.query('DELETE FROM "Todo" WHERE "userId"=$1 AND title=$2', [
      owner,
      title,
    ]);
    await db.query(
      'DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword=$2',
      [owner, keyword],
    );
    await Promise.all([db.end(), runtime.end(), cleanup.end()]);
  }
});
