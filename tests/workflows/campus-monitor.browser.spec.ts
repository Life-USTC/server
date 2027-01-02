import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import {
  ANALYSIS_VERSION,
  type Statement,
} from "../../src/features/agent/server/analysis";

const path = "/admin/campus";

test.use({ locale: "zh-CN" });

test("only administrators see published Agent outcomes and their source links", async ({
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
  const youngId = randomUUID();
  const runId = randomUUID();
  const officialTitle = "二课冬夜音乐会";
  const venue = "学生礼堂";
  const activity = "独立读书分享会";
  const outage = "教学楼临时停水";
  const deadline = "寒假留校登记截止";
  const hiddenTitle = "已撤回的音乐会通知";
  const draftTitle = "尚未发布的读书会";
  const proposalSummary = "未发布的模型草稿";
  const privateTool = "test_private_trace_tool";
  const start = "2027-01-09T19:00:00+08:00";
  const end = "2027-01-09T21:00:00+08:00";
  const main = page.getByRole("main");

  async function publish(
    title: string,
    items: Pick<Statement, "kind" | "title" | "youngId">[],
    status: "published" | "partial" | "running" = "published",
    withdrawn = false,
  ) {
    const id = randomUUID();
    const revisionId = randomUUID();
    const proposalItems: Statement[] = items.map((item) => ({
      ...item,
      change: "announcement",
      related: null,
      start,
      end,
      evidence: `${item.title}于2027年1月9日19:00至21:00。`,
      imageId: null,
      action: null,
      locations: [venue],
      audiences: [],
      tags: [],
    }));
    const body = proposalItems.map(({ evidence }) => evidence).join("\n");
    await db.query(
      `INSERT INTO "Publication"
       (id,"sourceId","canonicalUrl",title,"publishedAt","publicationType","updatedAt")
       VALUES ($1,$2,$3,$4,now(),'notice',now())`,
      [id, source, `https://test.invalid/${id}`, title],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"
       (id,"publicationId","revisionHash","observedAt","publishedAt","publicationType",title,"bodyText")
       VALUES ($1,$2,$1,now(),now(),'notice',$3,$4)`,
      [revisionId, id, title, body],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=$2,"deletedAt"=CASE WHEN $3 THEN now() ELSE NULL END WHERE id=$1',
      [id, revisionId, withdrawn],
    );
    await db.query(
      `INSERT INTO "PublicationAgentJob"
       ("revisionId",version,status,attempts,"runId",proposal,"updatedAt")
       VALUES ($1,$2,$3,1,$4,$5,now())`,
      [
        revisionId,
        ANALYSIS_VERSION,
        status,
        runId,
        {
          intent: "announcement",
          summary: proposalSummary,
          tags: [],
          highlights: [],
          imageIds: [],
          items: proposalItems,
          ...(status === "published" && {
            automaticLinks: items.flatMap(({ youngId }) =>
              youngId ? [youngId] : [],
            ),
          }),
        },
      ],
    );
    await db.query(
      `INSERT INTO "CampusBrief"
       ("revisionId",version,intent,summary,tags,highlights,"imageIds")
       VALUES ($1,$2,'announcement',$3,'{}','{}','{}')`,
      [revisionId, ANALYSIS_VERSION, body],
    );
    for (const [position, item] of proposalItems.entries())
      await db.query(
        `INSERT INTO "CampusItem"
         ("revisionId",position,occurrence,kind,change,title,evidence,"youngId","startsAt","endsAt",locations,audiences,tags)
         VALUES ($1,$2,$3,$4,'announcement',$5,$6,$7,$8::timestamptz AT TIME ZONE 'UTC',$9::timestamptz AT TIME ZONE 'UTC',$10,'{}','{}')`,
        [
          revisionId,
          position,
          item.youngId ? `young:${item.youngId}` : randomUUID(),
          item.kind,
          item.title,
          item.evidence,
          item.youngId,
          start,
          end,
          item.locations,
        ],
      );
    return { id, title, revisionId };
  }

  try {
    await db.query(
      `INSERT INTO "PublicationSource"
       (id,name,"updatedAt")
       VALUES ($1,'校园活动中心',now())`,
      [source],
    );
    await db.query(
      `INSERT INTO "YoungEvent"
       ("youngId",name,"categoryCode","isActive","startAt","endAt",location,"rawJson")
       VALUES ($1,$2,'0',true,$3::timestamptz AT TIME ZONE 'UTC',$4::timestamptz AT TIME ZONE 'UTC',$5,'{}')`,
      [youngId, officialTitle, start, end, venue],
    );
    const link = { kind: "activity", title: officialTitle, youngId } as const;
    const first = await publish("冬夜音乐会预告", [link]);
    const second = await publish("冬夜音乐会节目单", [link], "partial");
    await publish(hiddenTitle, [link], "published", true);
    const old = await publish("已更新的早期音乐会通知", [link]);
    const replacement = randomUUID();
    await db.query(
      `INSERT INTO "PublicationRevision"
        (id,"publicationId","revisionHash","observedAt","publishedAt","publicationType",title,"bodyText")
       VALUES ($1,$2,$1,now(),now(),'notice','通知更新','以更新内容为准。')`,
      [replacement, old.id],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=$2 WHERE id=$1',
      [old.id, replacement],
    );
    const standAlone = {
      kind: "activity",
      title: activity,
      youngId: null,
    } as const;
    const activitySource = await publish("读书分享会安排", [standAlone]);
    await publish(
      draftTitle,
      [{ ...standAlone, title: draftTitle }],
      "running",
    );
    const noticeSource = await publish("教学楼检修和寒假安排", [
      { kind: "service_change", title: outage, youngId: null },
      { kind: "deadline", title: deadline, youngId: null },
    ]);
    await db.query(
      `INSERT INTO "AgentRun"
       (id,purpose,model,version,status,tools,"revisionId",problem)
       VALUES ($1,'publication','deepseek-flash',$2,'failed',ARRAY[$3],$4,'timeout')`,
      [runId, ANALYSIS_VERSION, privateTool, first.revisionId],
    );

    const response = await page.goto(path);
    expect(response?.ok()).toBe(true);
    const html = await response?.text();
    expect(html).not.toContain(hiddenTitle);
    expect(html).not.toContain(old.title);
    expect(html).not.toContain(runId);
    expect(html).not.toContain(privateTool);
    expect(html).not.toContain(proposalSummary);

    await expect(
      main.getByRole("heading", { name: "Agent 处理成果" }),
    ).toBeVisible();
    const links = main.getByRole("link", { name: /二课关联/ });
    const activities = main.getByRole("link", { name: /新增活动/ });
    const notices = main.getByRole("link", { name: /通知事项/ });
    await expect(links).toContainText(/\b2\b/);
    await expect(activities).toContainText(/\b1\b/);
    await expect(notices).toContainText(/\b2\b/);
    const eventLink = main.locator(`a[href="/activities/${youngId}"]`);
    await expect(eventLink).toHaveCount(1);
    await expect(eventLink).toContainText(officialTitle);
    for (const { id, title } of [first, second])
      await expect(main.getByRole("link", { name: title })).toHaveAttribute(
        "href",
        `/notices/${id}`,
      );
    await expect(main.getByText(activity, { exact: true })).toHaveCount(0);
    await expect(main.getByText(outage, { exact: true })).toHaveCount(0);

    await activities.click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("view") === "activities",
    );
    await expect(main.getByText(activity, { exact: true })).toBeVisible();
    await expect(
      main.getByRole("link", { name: activitySource.title }),
    ).toHaveAttribute("href", `/notices/${activitySource.id}`);
    await expect(eventLink).toHaveCount(0);
    await expect(main.getByText(outage, { exact: true })).toHaveCount(0);
    await expect(main.getByText(draftTitle, { exact: true })).toHaveCount(0);

    await notices.click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("view") === "notices",
    );
    await expect(main.getByText(outage, { exact: true })).toBeVisible();
    await expect(main.getByText(deadline, { exact: true })).toBeVisible();
    const noticeLinks = main.getByRole("link", { name: noticeSource.title });
    await expect(noticeLinks).toHaveCount(2);
    await expect(noticeLinks.first()).toHaveAttribute(
      "href",
      `/notices/${noticeSource.id}`,
    );
    await expect(noticeLinks.last()).toHaveAttribute(
      "href",
      `/notices/${noticeSource.id}`,
    );
    await expect(main.getByText(activity, { exact: true })).toHaveCount(0);
    await expect(
      main.getByRole("button", {
        name: /审核|退回|撤回发布|重新分析/,
      }),
    ).toHaveCount(0);
    await expect(main.getByRole("link", { name: "运行记录" })).toHaveCount(0);
    const backfill = main.getByRole("spinbutton", { name: /回填天数/ });
    await expect(backfill).not.toBeVisible();
    await main.getByRole("button", { name: "处理设置" }).click();
    await expect(backfill).toBeVisible();

    const approval = await page.request.post(path, {
      form: { operation: "approve", target: first.revisionId, runId },
    });
    expect(approval.status()).toBe(409);
    expect(
      (
        await db.query(
          'SELECT status FROM "PublicationAgentJob" WHERE "revisionId"=$1',
          [first.revisionId],
        )
      ).rows,
    ).toEqual([{ status: "published" }]);
  } finally {
    await db.query('DELETE FROM "AgentRun" WHERE id=$1', [runId]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [youngId]);
    await db.end();
  }
});
