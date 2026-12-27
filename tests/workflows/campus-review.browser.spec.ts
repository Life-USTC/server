import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { Client } from "pg";
import {
  ANALYSIS_VERSION,
  type Statement,
} from "../../src/features/agent/server/analysis";

test.use({ locale: "zh-CN" });
test("private review publishes reversible links to a Young session only for the current run", async ({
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
  const item: Statement = {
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
  const series = randomUUID();
  const session: Statement = {
    ...item,
    kind: "activity",
    title: "书香校园读书会",
    start: "2031-01-06T14:00",
    end: "2031-01-06T16:00",
    locations: ["西校区图书馆"],
    tags: ["读书会"],
    evidence: "周一 14:00 至 16:00 在西校区图书馆举办书香校园读书会。",
    youngId: randomUUID(),
  };
  const article = `/news/${id}`;
  const detail = `/catalog/young-events/${session.youngId}`;
  const proposal = {
    summary,
    intent: "change",
    tags: ["图书馆"],
    highlights: [evidence],
    imageIds: [],
    eventChoices: [session.youngId],
    items: [item, { ...session, youngId: null }, { ...item, title: "重复项" }],
  };
  try {
    await db.query(
      `INSERT INTO "YoungEvent"("youngId",name,"categoryCode","isActive","startAt","endAt","rawJson")
       VALUES ($1,'校园阅读系列','1',true,NULL,NULL,'{}'),
              ($2,$3,'0',true,'2031-01-06 06:00','2031-01-06 08:00',jsonb_build_object('pid',$1::text))`,
      [series, session.youngId, session.title],
    );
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
      [revision, id, evidence + session.evidence],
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
    const pending = await request.get(detail);
    await expect(pending).toBeOK();
    expect(await pending.text()).not.toContain(article);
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
    await expect(page.getByRole("blockquote")).toHaveText([
      evidence,
      session.evidence,
    ]);
    // The parent is a real catalog record but was never returned for this run.
    const invalidChoice = await page.request.post(path, {
      form: {
        operation: "approve",
        target: revision,
        runId,
        "youngId-1": series,
        "skip-2": "on",
      },
    });
    expect(invalidChoice.status()).toBe(409);
    const edited = "周一东校区图书馆闭馆，西校区图书馆举办读书会。";
    await page.getByLabel("AI 摘要").fill(edited);
    await page.getByText("修正事项", { exact: true }).first().click();
    await page.getByLabel("事项名称").first().fill("图书馆临时闭馆");
    await page.getByLabel("结束或截止").first().fill("2030-01-01");
    await page.getByRole("button", { name: "审核通过并发布" }).click();
    await expect(page.getByText(/记录已变更/)).toBeVisible();
    await page.getByLabel("AI 摘要").fill(edited);
    await page.getByText("修正事项", { exact: true }).first().click();
    await page.getByLabel("事项名称").first().fill("图书馆临时闭馆");
    await page.getByText("修正事项", { exact: true }).nth(1).click();
    const choice = page.getByRole("combobox", { name: "关联二课场次" });
    await expect(choice).toHaveValue("");
    await choice.selectOption(String(session.youngId));
    await page.getByRole("checkbox", { name: "忽略这条事项" }).last().check();
    await page.getByRole("button", { name: "审核通过并发布" }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    const select = `SELECT b.summary,ci.title,ci."youngId",ci.live,ci."endDay",ci."endsAt"-ci."startsAt"=interval '1 day' AS day FROM "CampusBrief" b JOIN "CampusItem" ci USING ("revisionId") WHERE b."revisionId"=$1 ORDER BY ci.position`;
    expect((await db.query(select, [revision])).rows).toEqual([
      {
        summary: edited,
        title: "图书馆临时闭馆",
        youngId: null,
        live: false,
        endDay: true,
        day: true,
      },
      {
        summary: edited,
        title: session.title,
        youngId: session.youngId,
        live: false,
        endDay: false,
        day: false,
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
    const [guest, parent, ...navigations] = await Promise.all([
      request.get(detail),
      request.get(`/catalog/young-events/${series}`),
      request.get(`${detail}/__data.json`),
      request.get(`${article}/__data.json`),
      request.get("/news/campus/__data.json?view=all"),
    ]);
    for (const response of [guest, parent, ...navigations])
      await expect(response).toBeOK();
    expect(await guest.text()).toContain(article);
    expect(guest.headers()["cache-control"]).toContain("no-store");
    for (const navigation of navigations)
      expect(navigation.headers()["x-life-public-navigation"]).toBeUndefined();
    expect(await parent.text()).not.toContain(article);
    await db.query('UPDATE "Publication" SET "deletedAt"=now() WHERE id=$1', [
      id,
    ]);
    const hidden = await request.get(detail);
    await expect(hidden).toBeOK();
    expect(await hidden.text()).not.toContain(article);
    await db.query('UPDATE "Publication" SET "deletedAt"=NULL WHERE id=$1', [
      id,
    ]);
    const popup = page.waitForEvent("popup");
    await page.locator(`a[href="${article}"]`).click();
    const reader = await popup;
    const main = reader.getByRole("main");
    const eventLink = main.locator(`a[href="${detail}"]`);
    const noticeLink = main.locator(`a[href="${article}"]`);
    await eventLink.click();
    await expect(reader).toHaveURL(detail);
    await noticeLink.click();
    await expect(reader).toHaveURL((url) => url.pathname === article);
    await reader.goto("/news/campus?view=all");
    await eventLink.click();
    await expect(reader).toHaveURL(detail);
    await expect(noticeLink).toBeVisible();
    await approveUnlinkedCorrection(db, reader, id, session);
    await page.getByRole("button", { name: "撤回发布" }).click();
    await expect(page.getByText("已保存", { exact: true })).toBeVisible();
    expect((await db.query(select, [revision])).rowCount).toBe(0);
    await reader.reload();
    await expect(
      main.getByRole("heading", { name: session.title }),
    ).toBeVisible();
    await expect(noticeLink).toHaveCount(0);
    await reader.close();
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [id]);
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" IN ($1,$2)', [
      series,
      session.youngId,
    ]);
    await db.end();
  }
});

async function approveUnlinkedCorrection(
  db: Client,
  page: Page,
  sourceId: string,
  session: Statement,
) {
  const id = randomUUID();
  const summary = "读书会改期，时间另行通知。";
  const related = `young:${session.youngId}`;
  const item = {
    ...session,
    related,
    change: "update",
    start: null,
    end: null,
    evidence: summary,
  };
  await db.query(
    `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","updatedAt")
     VALUES ($1,$2,'https://example.invalid/update',$3,'notice',now())`,
    [id, sourceId, summary],
  );
  await db.query(
    `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt","publicationType","bodyText",title)
     VALUES ($1,$1,$1,now(),'notice',$2,$2)`,
    [id, summary],
  );
  await db.query(
    'UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1',
    [id],
  );
  await db.query(
    `INSERT INTO "PublicationAgentJob"("revisionId",version,status,proposal,"runId","updatedAt")
     VALUES ($1,$2,'review',$3,$4,now())`,
    [
      id,
      ANALYSIS_VERSION,
      {
        summary,
        intent: "change",
        tags: [],
        highlights: [],
        imageIds: [],
        items: [item],
      },
      randomUUID(),
    ],
  );
  await page.goto(`/admin/campus?revision=${id}`);
  await page.getByRole("checkbox", { name: "取消关联" }).check();
  await page.getByRole("button", { name: "审核通过并发布" }).click();
  await expect(page.getByText("已保存", { exact: true })).toBeVisible();
  const saved = await db.query(
    'SELECT occurrence,"youngId" FROM "CampusItem" WHERE "revisionId"=$1',
    [id],
  );
  expect(saved.rows).toEqual([{ occurrence: related, youngId: null }]);
  await page.goto(`/catalog/young-events/${session.youngId}`);
  await expect(page.locator(`main a[href="/news/${sourceId}"]`)).toBeVisible();
  await expect(page.locator(`main a[href="/news/${id}"]`)).toHaveCount(0);
}
