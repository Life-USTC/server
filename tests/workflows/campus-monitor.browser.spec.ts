import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { ANALYSIS_VERSION } from "../../src/features/agent/server/analysis";

const path = "/admin/campus";

test.use({ locale: "zh-CN" });

test("administrators can find run failures and article outcomes without exposing private data", async ({
  page,
  request,
}) => {
  expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(303);
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  expect((await request.get(path)).status()).toBe(403);
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();

  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const source = randomUUID();
  const title = "图书馆校园活动";
  const hiddenTitle = "不可见的校园活动";
  const proposalText = "内部模型结果，仅用于测试";
  const earlierTitle = "上周图书馆活动";
  const current = { publication: randomUUID(), revision: randomUUID() };
  const hidden = { publication: randomUUID(), revision: randomUUID() };
  const earlier = { publication: randomUUID(), revision: randomUUID() };
  const failed = randomUUID();
  const completed = randomUUID();
  const hiddenRun = randomUUID();
  const earlierRun = randomUUID();
  const anotherPurpose = randomUUID();

  try {
    await db.query(
      `INSERT INTO "PublicationSource" (id,name,"updatedAt") VALUES ($1,'图书馆',now())`,
      [source],
    );
    for (const [article, name] of [
      [current, title],
      [hidden, hiddenTitle],
      [earlier, earlierTitle],
    ] as const) {
      await db.query(
        `INSERT INTO "Publication" (id,"sourceId","canonicalUrl",title,"publicationType","updatedAt")
         VALUES ($1,$2,$3,$4,'notice',now())`,
        [
          article.publication,
          source,
          `https://test.invalid/${article.publication}`,
          name,
        ],
      );
      await db.query(
        `INSERT INTO "PublicationRevision" (id,"publicationId","revisionHash","observedAt","publicationType",title,"bodyText")
         VALUES ($1,$2,$1,now(),'notice',$3,$3)`,
        [article.revision, article.publication, name],
      );
      await db.query(
        `UPDATE "Publication" SET "currentRevisionId"=$2, "deletedAt"=CASE WHEN $3 THEN now() ELSE NULL END WHERE id=$1`,
        [article.publication, article.revision, article === hidden],
      );
    }
    await db.query(
      `INSERT INTO "AgentRun" (id,purpose,model,version,status,tools,"revisionId",problem,"startedAt","finishedAt","elapsedMs","inputTokens","cachedTokens","outputTokens")
       VALUES ($1,'publication','deepseek-flash',$6,'failed',ARRAY['search_events'],$7,'timeout',now()-interval '15 minutes',now()-interval '14 minutes',45000,1278,640,220),
              ($2,'publication','deepseek-flash',$6,'complete',ARRAY['search_events'],$7,NULL,now()-interval '5 minutes',now()-interval '4 minutes',1030,1429,1024,609),
              ($3,'publication','deepseek-flash',$6,'failed','{}',$8,'provider',now()-interval '3 minutes',now()-interval '2 minutes',1000,130,0,10),
              ($4,'publication','deepseek-flash',$6,'abandoned','{}',$9,'abandoned',now()-interval '2 days',now()-interval '2 days',1090,1394,768,209),
              ($5,'web','deepseek-flash',$6,'failed',ARRAY['read_news'],NULL,'provider',now()-interval '1 minute',now(),3000,1500,256,190)`,
      [
        failed,
        completed,
        hiddenRun,
        earlierRun,
        anotherPurpose,
        ANALYSIS_VERSION,
        current.revision,
        hidden.revision,
        earlier.revision,
      ],
    );
    await db.query(
      `INSERT INTO "PublicationAgentJob" ("revisionId",version,status,attempts,"runId",proposal,"updatedAt")
       VALUES ($1,$2,'partial',2,$3,$4,now()), ($5,$2,'partial',1,$6,$4,now())`,
      [
        current.revision,
        ANALYSIS_VERSION,
        completed,
        {
          summary: proposalText,
          skipped: [{ position: 0, reason: "ambiguous_event" }],
        },
        hidden.revision,
        hiddenRun,
      ],
    );
    await db.query(
      `INSERT INTO "CampusBrief" ("revisionId",version,intent,summary,tags,highlights,"imageIds")
       VALUES ($1,$2,'announcement',$3,ARRAY['图书馆'],ARRAY[$3],'{}')`,
      [current.revision, ANALYSIS_VERSION, title],
    );

    const dashboard = await page.goto(path);
    expect(dashboard?.ok()).toBe(true);
    const html = await dashboard?.text();
    expect(html).not.toContain(hiddenTitle);
    expect(html).not.toContain(hidden.revision);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Agent 运行监控" }),
    ).toBeVisible();
    await expect(main.getByRole("link", { name: "运行记录" })).toBeVisible();
    await expect(main.getByRole("link", { name: "文章处理" })).toBeVisible();
    await expect(
      main.getByText("deepseek-flash", { exact: true }).first(),
    ).toBeVisible();

    const failedOnly = `${path}?view=runs&purpose=publication&state=failed`;
    await page.goto(`${failedOnly}&range=24h`);
    const article = page.getByRole("link", { name: title, exact: true });
    await expect(article).toHaveAttribute(
      "href",
      `/news/${current.publication}`,
    );
    await expect(main.getByText(earlierTitle, { exact: true })).toHaveCount(0);
    const details = main.locator("details").filter({ has: article });
    await details.locator("summary").press("Enter");
    await expect(
      details.getByText("search_events", { exact: true }),
    ).toBeVisible();
    await expect(main.getByText("read_news", { exact: true })).toHaveCount(0);
    await page.goto(`${failedOnly}&range=7d`);
    await expect(
      main.getByRole("link", { name: earlierTitle, exact: true }),
    ).toBeVisible();

    await main.getByRole("link", { name: "文章处理" }).click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("view") === "jobs",
    );
    const jobsUrl = `${path}?view=jobs&state=partial`;
    const response = await page.goto(jobsUrl);
    expect(response).not.toBeNull();
    expect(await response?.text()).not.toContain(proposalText);
    expect(await response?.text()).not.toContain(hiddenTitle);
    expect(await response?.text()).not.toContain(hidden.revision);

    await expect(article).toHaveAttribute(
      "href",
      `/news/${current.publication}`,
    );
    await main
      .locator("details")
      .filter({ has: article })
      .locator("summary")
      .press("Enter");
    await expect(
      main.getByText("无法唯一确定二课场次", { exact: true }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: /审核|退回|撤回发布|重新分析/ }),
    ).toHaveCount(0);

    for (const operation of [
      "approve",
      "reject",
      "retract",
      "retry",
      "queue",
    ]) {
      const result = await page.request.post(path, {
        form: { operation, target: current.revision, runId: completed },
      });
      expect(result.status(), operation).toBe(409);
    }
    expect(
      (
        await db.query(
          'SELECT status FROM "PublicationAgentJob" WHERE "revisionId"=$1',
          [current.revision],
        )
      ).rows,
    ).toEqual([{ status: "partial" }]);
  } finally {
    await db.query('DELETE FROM "AgentRun" WHERE id = ANY($1::text[])', [
      [failed, completed, hiddenRun, earlierRun, anotherPurpose],
    ]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});

test("processing settings can pause the queue and reject startup without a model key", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const key = `publication-v${ANALYSIS_VERSION}`;
  const select = `SELECT * FROM "PublicationAgentControl" WHERE key=$1`;
  const [previous] = (await db.query(select, [key])).rows;
  try {
    await db.query(
      `INSERT INTO "PublicationAgentControl" (key,"enabledAt","dailyLimit","archiveDays","updatedAt")
       VALUES ($1,now(),8,2,now()) ON CONFLICT (key) DO UPDATE
       SET "enabledAt"=EXCLUDED."enabledAt","dailyLimit"=EXCLUDED."dailyLimit","archiveDays"=EXCLUDED."archiveDays"`,
      [key],
    );
    await expect(
      await page.request.post(path, { form: { operation: "pause" } }),
    ).toBeOK();
    expect((await db.query(select, [key])).rows[0]).toMatchObject({
      enabledAt: null,
      dailyLimit: 8,
      archiveDays: 2,
    });
    await page.goto(path);
    await expect(
      page.getByRole("main").getByText("已暂停", { exact: true }),
    ).toBeVisible();

    const start = await page.request.post(path, {
      form: { operation: "start", dailyLimit: "4", archiveDays: "7" },
    });
    const [control] = (await db.query(select, [key])).rows;
    if (start.status() === 503) {
      expect(control).toMatchObject({
        enabledAt: null,
        dailyLimit: 8,
        archiveDays: 2,
      });
    } else {
      await expect(start).toBeOK();
      expect(control).toMatchObject({
        enabledAt: expect.any(Date),
        dailyLimit: 4,
        archiveDays: 7,
      });
    }
  } finally {
    if (previous) {
      await db.query(
        `UPDATE "PublicationAgentControl" SET "enabledAt"=$2,"dailyLimit"=$3,"archiveDays"=$4,
          "scanBefore"=$5,"scanFinished"=$6,"updatedAt"=$7 WHERE key=$1`,
        [
          key,
          previous.enabledAt,
          previous.dailyLimit,
          previous.archiveDays,
          previous.scanBefore,
          previous.scanFinished,
          previous.updatedAt,
        ],
      );
    } else {
      await db.query('DELETE FROM "PublicationAgentControl" WHERE key=$1', [
        key,
      ]);
    }
    await db.end();
  }
});
