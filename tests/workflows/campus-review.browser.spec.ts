import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { ANALYSIS_VERSION } from "../../src/features/agent/server/analysis";

test.use({ locale: "zh-CN" });
test("review is private, conditional on the current run and reversible", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const id = randomUUID(),
    revision = randomUUID(),
    runId = randomUUID();
  const evidence = "东校区图书馆周一暂停开放。";
  const summary = "周一闭馆";
  const item = {
    kind: "service_change",
    title: "图书馆闭馆",
    change: "announcement",
    related: null,
    start: "2031-01-06",
    end: "2031-01-06",
    locations: ["东校区"],
    audiences: [],
    action: null,
    tags: ["开放时间"],
    evidence,
    imageId: null,
    youngId: null,
  };
  const proposal = {
    summary,
    intent: "change",
    tags: ["图书馆"],
    highlights: [evidence],
    imageIds: [],
    items: [item, { ...item, title: "重复项" }],
  };
  try {
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'图书馆',now())`,
      [id],
    );
    await db.query(
      `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","updatedAt") VALUES ($1,$1,'https://example.invalid','校园服务调整','notice',now())`,
      [id],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt","publicationType","bodyText",title) VALUES ($1,$2,$1,now(),'notice',$3,'校园服务调整')`,
      [revision, id, evidence],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId"=$2 WHERE id=$1`,
      [id, revision],
    );
    const path = "/admin/campus";
    expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(303);
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await page.goto(path);
    await page.getByText("处理设置", { exact: true }).click();
    await page.getByLabel("指定文章 ID").fill(id);
    await page.getByRole("button", { name: "加入队列" }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    const job = await db.query(
      `UPDATE "PublicationAgentJob" SET status='review',proposal=$2,"runId"=$3 WHERE "revisionId"=$1 AND status='queued' AND NOT live AND version=$4`,
      [revision, proposal, runId, ANALYSIS_VERSION],
    );
    expect(job.rowCount).toBe(1);
    await page.goto(`${path}?revision=${revision}`);
    const queue = page.getByRole("combobox", { name: "处理队列" });
    await expect(queue).toHaveValue("review");
    await expect(queue.getByRole("option", { selected: true })).toHaveText(
      "待审核 (1)",
    );
    const runs = page.getByText("今日运行", { exact: true });
    await expect(runs).toBeHidden();
    await page.getByText("近期运行记录", { exact: true }).click();
    await expect(runs).toBeVisible();
    await expect(page.getByRole("blockquote")).toHaveText([evidence]);
    const edited = "东校区图书馆周一闭馆";
    await page.getByLabel("AI 摘要").fill(edited);
    await page.getByText("修正事项", { exact: true }).first().click();
    await page.getByLabel("事项名称").first().fill("图书馆临时闭馆");
    await page.getByLabel("结束或截止").first().fill("2030-01-01");
    await page.getByRole("button", { name: "审核通过并发布" }).click();
    await expect(page.getByText(/记录已变更/)).toBeVisible();
    await page.getByLabel("AI 摘要").fill(edited);
    await page.getByText("修正事项", { exact: true }).first().click();
    await page.getByLabel("事项名称").first().fill("图书馆临时闭馆");
    await page.getByRole("checkbox", { name: "忽略这条事项" }).last().check();
    await page.getByRole("button", { name: "审核通过并发布" }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    const select = `SELECT b.summary,ci.title,ci.live,ci."endDay",ci."endsAt"-ci."startsAt"=interval '1 day' AS day FROM "CampusBrief" b JOIN "CampusItem" ci USING ("revisionId") WHERE b."revisionId"=$1`;
    expect((await db.query(select, [revision])).rows).toEqual([
      {
        summary: edited,
        title: "图书馆临时闭馆",
        live: false,
        endDay: true,
        day: true,
      },
    ]);
    const duplicate = await page.request.post(path, {
      form: { operation: "approve", target: revision, runId },
    });
    expect(duplicate.status()).toBe(409);
    await queue.selectOption({ label: "已通过 (1)" });
    await page.getByRole("button", { name: "查看", exact: true }).click();
    await expect(queue).toHaveValue("approved");
    await expect(page.getByLabel("AI 摘要")).toHaveValue(edited);
    await expect(page.getByText("重复项")).toHaveCount(0);
    await page.getByRole("button", { name: "撤回发布" }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    expect((await db.query(select, [revision])).rowCount).toBe(0);
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [id]);
    await db.end();
  }
});
