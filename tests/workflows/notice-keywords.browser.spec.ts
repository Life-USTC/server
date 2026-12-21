import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("readers can preview a news topic, follow new notices and remove the subscription", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const sourceId = `topic-${clientRunId}`;
  const host = "notice-browser.example";
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const path = "/api/ingestion/publications/batches";
  const inbox = "/workspace/notifications";
  const observedAt = new Date().toISOString();
  const run = {
    clientRunId,
    protocolVersion: "1",
    producerVersion: "playwright",
    observedAt,
    sources: [{ id: sourceId, name: "校园服务", allowedHosts: [host] }],
  };
  const article = {
    sourceId,
    title: "高新园区班车运行时刻表（暑期）",
    publicationType: "notice",
    canonicalUrl: `https://${host}/history`,
    revisionHash: "1".repeat(64),
    observedAt,
    publishedAt: observedAt,
  };
  const signed = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "zh-cn" },
    }),
  ).toBeOK();
  await db.connect();
  try {
    await expect(
      await page.request.post(path, {
        headers,
        data: { ...run, batchId: randomUUID(), items: [article] },
      }),
    ).toBeOK();
    await page.goto(`/news?source=${sourceId}`);
    const main = page.getByRole("main");
    await main.getByRole("link", { name: article.title }).click();
    await expect(
      main.getByRole("heading", { name: article.title, level: 1 }),
    ).toBeVisible();
    await main.getByRole("link", { name: "#校车", exact: true }).click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("keyword") === "校车",
    );
    await expect(main.getByRole("link", { name: article.title })).toBeVisible();
    await main.getByRole("link", { name: "订阅关键词" }).click();
    const input = main.getByRole("textbox", { name: "通知关键词" });
    await expect(input).toHaveValue("校车");
    await main.getByRole("button", { name: "订阅", exact: true }).click();
    const remove = main.getByRole("button", { name: "取消订阅「校车」" });
    await expect(remove).toBeVisible();
    await page.reload();
    await expect(remove).toBeVisible();
    await input.fill("班车");
    await input.press("Enter");
    await expect(main.getByRole("alert")).toHaveText("已订阅这个关键词。");
    await page.goto("/news?query=校园招聘");
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(input).toHaveValue("校园招聘");
    await expect(
      main.getByRole("button", { name: "取消订阅「校园招聘」" }),
    ).toHaveCount(0);
    await input.press("Enter");
    await main.getByRole("button", { name: "取消订阅「校园招聘」" }).click();
    await expect(
      main.getByRole("button", { name: "取消订阅「校园招聘」" }),
    ).toHaveCount(0);
    await main
      .getByRole("button", { name: "订阅「奖学金」", exact: true })
      .click();
    await expect(
      main.getByRole("button", { name: "取消订阅「奖学金」" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await main.getByRole("link", { name: /校车\s*查看往期通知/ }).click();
    await expect(main.getByRole("link", { name: article.title })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("type")).toBe("notice");
    const update = {
      ...article,
      title: "高新校区班车调整通知",
      canonicalUrl: `https://${host}/new`,
      revisionHash: "2".repeat(64),
    };
    await expect(
      await page.request.post(path, {
        headers,
        data: { ...run, batchId: randomUUID(), items: [update] },
      }),
    ).toBeOK();
    await page.goto(`${inbox}?unread=true`);
    await expect(main.getByText(article.title)).toHaveCount(0);
    const row = main.getByRole("listitem").filter({ hasText: update.title });
    await expect(row).toContainText("匹配关键词「校车」");
    await row.getByRole("button", { name: "标为已读" }).click();
    await expect(row).toHaveCount(0);
    await main.getByRole("link", { name: "全部", exact: true }).click();
    await row.getByRole("link", { name: update.title }).click();
    await expect(
      main.getByRole("heading", { name: update.title }),
    ).toBeVisible();
    await page.goto(`${inbox}?view=keywords`);
    await remove.click();
    await expect(remove).toHaveCount(0);
    await main.getByRole("link", { name: "全部", exact: true }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname === inbox && !url.search,
    );
    await expect(row).toHaveCount(0);
  } finally {
    await db.query(`DELETE FROM "UserNoticeRead" WHERE "userId"=$1`, [user.id]);
    await db.query(
      `DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword IN ('校车','奖学金','校园招聘')`,
      [user.id],
    );
    await db.query(
      `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)`,
      [sourceId],
    );
    await db.query(`DELETE FROM "PublicationSource" WHERE id=$1`, [sourceId]);
    await db.query(`DELETE FROM "IngestionRun" WHERE "clientRunId"=$1`, [
      clientRunId,
    ]);
    await db.end();
  }
});
