import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("reviewed time, location and corrections reach the reader and both search surfaces", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const source = randomUUID();
  const ids = Array.from({ length: 3 }, () => randomUUID());
  const [open, expired, correction] = ids;
  const keyword = `星桥${source.slice(0, 6)}`;
  const titles = ["志愿岗位报名", "昨日的报名", "本次志愿活动取消"];
  const item = "招募引导员";
  try {
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'志愿者中心',now())`,
      [source],
    );
    for (const [i, id] of ids.entries()) {
      const published = new Date(
        Date.now() - (i === 0 ? 8 : i === 1 ? 1 : 0) * 86400000,
      );
      await db.query(
        `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","publishedAt","updatedAt") VALUES ($1,$2,$3,$4,'notice',$5,now())`,
        [id, source, `https://test.invalid/${id}`, titles[i], published],
      );
      await db.query(
        `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt",title,"publicationType","publishedAt","bodyText") VALUES ($1,$1,encode(sha256(convert_to($1,'UTF8')),'hex'),now(),$2,'notice',$3,'图书馆招募引导员')`,
        [id, titles[i], published],
      );
      await db.query(
        'UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1',
        [id],
      );
      if (i === 2) continue;
      await db.query(
        `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds") VALUES ($1,1,'opportunity','招募志愿者',ARRAY[$2],ARRAY['图书馆招募引导员'],'{}')`,
        [id, keyword],
      );
      await db.query(
        `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"startsAt","endsAt",locations,audiences,tags) VALUES ($1,0,$1,'deadline','announcement',$2,'图书馆招募引导员',now()-interval '5 days',$3,ARRAY['西校区图书馆'],ARRAY['本科生'],ARRAY[$4])`,
        [
          id,
          item,
          new Date(Date.now() + (i === 1 ? -2 : 5) * 86400000),
          keyword,
        ],
      );
    }
    const params = { query: keyword, fold: 1 };
    const result = await request.get("/api/publications", { params });
    await expect(result).toBeOK();
    const articles = (await result.json()).data;
    expect(articles.map((r: { id: string }) => r.id)).toEqual([open, expired]);
    expect(articles[0]).not.toHaveProperty("brief");
    const global = await request.get("/api/search", {
      params: { q: keyword, locale: "zh-cn" },
    });
    await expect(global).toBeOK();
    expect((await global.json()).groups[0].items[0]).toMatchObject({
      title: titles[0],
      description: expect.stringContaining("进行中"),
    });
    const tag = await request.get("/api/publications", { params: { keyword } });
    expect((await tag.json()).pagination.total).toBe(2);
    const paramsForUpdates = new URLSearchParams({
      query: `${keyword} 西校区`,
      kind: "deadline",
    });
    const path = `/notices/updates?${paramsForUpdates}`;
    await page.goto(`/news/campus?${paramsForUpdates}`);
    await expect(page).toHaveURL(path);
    const main = page.getByRole("main");
    const entry = main.getByRole("article");
    await expect(entry).toHaveCount(1);
    await expect(entry.locator(`a[href^="/notices/${open}"]`)).toHaveCount(1);
    await expect(
      entry.getByText("西校区图书馆", { exact: true }),
    ).toBeVisible();
    await expect(entry.getByText(/本科生/)).toBeVisible();
    const follow = main.getByRole("link", { name: "关注事项", exact: true });
    await expect(follow).toHaveAttribute(
      "href",
      `/workspace/campus?occurrence=${open}`,
    );
    await entry.getByRole("link", { name: item, exact: true }).click();
    await expect(main.getByRole("heading", { name: titles[0] })).toBeVisible();
    const lead = main.getByText("摘要：招募志愿者", { exact: true });
    await expect(lead).toBeVisible();
    const topic = main.getByRole("link", { name: `#${keyword}`, exact: true });
    await expect(topic).toHaveAttribute(
      "href",
      `/notices?query=${encodeURIComponent(keyword)}&fold=1`,
    );
    const tagBox = await topic.boundingBox();
    const leadBox = await lead.boundingBox();
    expect(tagBox && leadBox && tagBox.y + tagBox.height <= leadBox.y).toBe(
      true,
    );
    await expect(main.getByText("AI 摘要", { exact: true })).toHaveCount(0);
    const excerpts = main.getByText("原文摘录", { exact: true });
    const audience = main.getByText(/适用.*本科生/);
    await expect(audience).toBeHidden();
    await expect(main.getByRole("blockquote")).toHaveCount(0);
    await excerpts.click();
    await expect(audience).toBeVisible();
    await expect(main.getByRole("blockquote")).toHaveText(["图书馆招募引导员"]);
    await db.query(
      `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds") VALUES ($1,1,'change','已取消',ARRAY[$2],'{}','{}')`,
      [correction, keyword],
    );
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,locations,audiences,tags)
   VALUES ($1,0,$2,'deadline','cancelled','取消招募','本次活动已取消',ARRAY['西校区图书馆'],'{}',ARRAY[$3])`,
      [correction, open, keyword],
    );
    await page.reload();
    await expect(main.getByText("已取消", { exact: true })).toBeVisible();
    await expect(lead).toHaveCount(0);
    await expect(follow).toHaveCount(0);
    await excerpts.click();
    await expect(main.getByRole("blockquote")).toHaveText(["本次活动已取消"]);
    await expect(
      main.getByRole("link", { name: "查看后续通知" }),
    ).toHaveAttribute("href", new RegExp(correction));
    await page.goto(path);
    await expect(main.getByRole("article")).toHaveCount(0);
    await main.getByRole("link", { name: "变更记录", exact: true }).click();
    await expect(main.getByRole("link", { name: "取消招募" })).toBeVisible();
    const corrected = await request.get("/api/search", {
      params: { q: keyword, locale: "zh-cn" },
    });
    const hits = (await corrected.json()).groups[0].items;
    expect(hits).toContainEqual(
      expect.objectContaining({
        id: `publication:${open}`,
        description: expect.stringContaining("已有后续通知 · 已取消"),
      }),
    );

    // Only the original notice mentions the time. The later cancellation has
    // no date and belongs to just one of the sessions in the original.
    await db.query(
      `UPDATE "CampusItem" SET title='光谱成像引导员招募',"startsAt"='2027-01-09 06:00',"endsAt"='2027-01-09 09:00'
       WHERE "revisionId"=$1`,
      [open],
    );
    const shared = "光谱成像讲座面向全校师生，实验室开放申请面向研究生。";
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"startsAt","endsAt","endDay",locations,audiences,tags)
       VALUES ($1,1,$1||'-talk','activity','announcement','光谱成像讲座',$2, '2027-01-09 02:00','2027-01-09 03:00',false,ARRAY['东校区图书馆'],ARRAY['全校师生'],'{}'),
              ($1,2,$1||'-apply','deadline','announcement','实验室开放申请',$2,null,'2027-01-12 16:00',true,ARRAY['东校区'],ARRAY['研究生'],'{}')`,
      [open, shared],
    );
    const query = "西区图书馆1月9日下午还有光谱成像引导员招募吗？";
    for (const [phrase, matches] of [
      [query, [correction]],
      ["西区 光谱成像 2027-01-09 16:59", [correction]],
      ["西区 光谱成像 2027-01-09 17:00", []],
      ["西区 光谱成像 2028-01-09", []],
      ["东区1月9日上午光谱成像讲座", [open]],
      ["东区1月9日下午光谱成像讲座", []],
      ["西区1月9日上午光谱成像讲座", []],
      ["实验室开放申请 1月12日", [open]],
      ["实验室开放申请 1月12日下午", []],
      ["实验室开放申请 1月13日", []],
    ] as const) {
      const res = await request.get("/api/publications", {
        params: { query: phrase, fold: 1 },
      });
      await expect(res).toBeOK();
      expect(
        (await res.json()).data.map((row: { id: string }) => row.id),
        phrase,
      ).toEqual(matches);
    }
    const selected = await request.get("/api/search", {
      params: { q: query, locale: "en-us" },
    });
    expect((await selected.json()).groups[0].items).toEqual([
      expect.objectContaining({
        id: `publication:${correction}`,
        description: expect.stringContaining("Cancelled"),
      }),
    ]);
    // Put both items in the future so their detail actions are available.
    await db.query(
      `UPDATE "CampusItem" SET "startsAt"=now()+interval '1 day',
         "endsAt"=now()+interval '2 days',"endDay"=false
       WHERE "revisionId"=$1 AND position IN (1,2)`,
      [open],
    );
    await page.goto(`/notices/${open}`);
    await expect(entry).toHaveCount(3);
    await expect(follow).toHaveCount(1);
    const activity = entry.getByRole("link", { name: "光谱成像讲座" });
    const activityPath = `/activities/notice-${open}-talk`;
    await expect(activity).toHaveAttribute("href", activityPath);
    await expect(entry.getByText("研究生", { exact: true })).toBeVisible();
    await expect(follow).toHaveAttribute(
      "href",
      `/workspace/campus?occurrence=${open}-apply`,
    );
    await expect(
      entry.filter({ hasText: "取消招募" }).getByText("已取消"),
    ).toBeVisible();
    await excerpts.click();
    await expect(main.getByRole("link", { name: /原文依据/ })).toHaveCount(3);
    await expect(main.getByRole("blockquote")).toHaveCount(2);
    await expect(
      main.getByRole("blockquote").filter({ hasText: shared }),
    ).toBeVisible();
    await activity.click();
    await expect(
      page.getByRole("dialog", { name: "光谱成像讲座" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto(activityPath);
    await expect(
      main.getByRole("heading", { name: "光谱成像讲座" }),
    ).toBeVisible();
    await expect(main.getByText("全校师生", { exact: true })).toBeVisible();
    const history = `/notices/updates?${new URLSearchParams({ query, view: "changes" })}`;
    await page.goto(history);
    await expect(main.getByRole("link", { name: "取消招募" })).toBeVisible();
    await db.query(
      'UPDATE "PublicationRevision" SET "isTombstone"=true WHERE id=$1',
      [open],
    );
    await page.reload();
    await expect(main.getByRole("article")).toHaveCount(0);
    await db.query('UPDATE "Publication" SET "deletedAt"=now() WHERE id=$1', [
      correction,
    ]);
    await page.goto(`${path}&view=all`);
    await expect(main.getByRole("article")).toHaveCount(1);
    await expect(main.getByText("已结束", { exact: true })).toBeVisible();
    const remaining = await request.get("/api/publications", { params });
    expect(
      (await remaining.json()).data.map((r: { id: string }) => r.id),
    ).toEqual([expired]);
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});

test("independent announcements keep their own evidence and share one Young session", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const youngId = randomUUID();
  const detail = `/activities/${youngId}`;
  const title = `星夜观测${youngId.slice(0, 6)}`;
  const venue = "西区天文台观测平台";
  const sources: string[] = [];
  try {
    await db.query(
      `INSERT INTO "YoungEvent"("youngId",name,"categoryCode","isActive","startAt","endAt",location,"rawJson")
       VALUES ($1,$2,'0',true,now()+interval '1 day',now()+interval '26 hours',$3,'{}')`,
      [youngId, title, venue],
    );
    async function publish(
      source: string,
      summary: string,
      evidence: string,
      daysAgo: number,
      highlight = evidence,
    ) {
      const sourceId = randomUUID();
      sources.push(sourceId);
      const host = "observatory.example";
      const canonicalUrl = `https://${host}/notices/${sourceId}`;
      const noticeTitle = `${source}观测须知`;
      const publishedAt = new Date(
        Date.now() - daysAgo * 86400000,
      ).toISOString();
      const observedAt = new Date().toISOString();
      const markdown = `${evidence}\n\n[观测须知](${canonicalUrl})\n`;
      const sha256 = createHash("sha256").update(markdown).digest("hex");
      const headers = {
        "X-Publication-Ingestion-Secret": "local-publication-workflow",
      };
      const batch = await request.post("/api/ingestion/publications/batches", {
        headers,
        data: {
          protocolVersion: "1",
          producerVersion: "playwright",
          clientRunId: sourceId,
          batchId: sourceId,
          observedAt,
          sources: [{ id: sourceId, name: source, allowedHosts: [host] }],
          items: [
            {
              sourceId,
              canonicalUrl,
              sourcePageUrl: canonicalUrl,
              title: noticeTitle,
              publicationType: "notice",
              revisionHash: sha256,
              observedAt,
              publishedAt,
              bodyText: evidence,
              objects: [
                {
                  kind: "body_markdown",
                  contentType: "text/markdown",
                  size: Buffer.byteLength(markdown),
                  sha256,
                },
              ],
            },
          ],
        },
      });
      await expect(batch).toBeOK();
      const {
        results: [{ publicationId, revisionId }],
      }: { results: { publicationId: string; revisionId: string }[] } =
        await batch.json();
      const plan = await request.post(
        "/api/ingestion/publications/objects/plan",
        {
          headers,
          data: {
            batchId: sourceId,
            objects: [{ kind: "body_markdown", sha256 }],
          },
        },
      );
      await expect(plan).toBeOK();
      const {
        objects: [upload],
      } = await plan.json();
      if (upload.status !== "already_present")
        await expect(
          await request.put(upload.uploadUrl, {
            headers: { ...headers, ...upload.requiredHeaders },
            data: markdown,
          }),
        ).toBeOK();
      await db.query(
        `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds")
         VALUES ($1,1,'announcement',$2,'{}',ARRAY[$3],'{}')`,
        [revisionId, summary, highlight],
      );
      await db.query(
        `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"youngId","startsAt","endsAt",locations,audiences,tags)
         SELECT $1,0,'young:'||"youngId",'activity','announcement',name,$2,"youngId","startAt","endAt",'{}','{}','{}'
         FROM "YoungEvent" WHERE "youngId"=$3`,
        [revisionId, evidence, youngId],
      );
      return {
        publicationId,
        revisionId,
        title: noticeTitle,
        canonicalUrl,
        summary,
        highlight,
        source,
        publishedAt,
      };
    }
    const first = await publish(
      "天文协会",
      "提供望远镜",
      "观测现场可借用天文望远镜。",
      2,
      "可借用天文望远镜",
    );
    const second = await publish(
      "学生会",
      "请携带学生证",
      "参加观测的同学请凭学生证入场。",
      1,
    );
    const main = page.getByRole("main");
    const eventLink = main.locator(`a[href="${detail}"]`);
    const marks = main.locator(".publication-body mark.publication-highlight");
    const related = main.getByRole("region", { name: "相关通知" });
    for (const notice of [first, second]) {
      await page.goto(`/news/${notice.publicationId}`);
      await expect(page).toHaveURL(`/notices/${notice.publicationId}`);
      const lead = main.getByText(`摘要：${notice.summary}`, { exact: true });
      await expect(
        main.getByRole("link", { name: "查看原文", exact: true }),
      ).toHaveAttribute("href", notice.canonicalUrl);
      await expect(lead).toBeVisible();
      await expect(main.getByText("AI 摘要", { exact: true })).toHaveCount(0);
      await expect(main.getByText("已人工审核", { exact: true })).toHaveCount(
        0,
      );
      await expect(eventLink).toContainText(title);
      await expect(eventLink).toContainText(venue);
      const card = await eventLink.boundingBox();
      const intro = await lead.boundingBox();
      expect(card && intro && card.y + card.height <= intro.y).toBe(true);
      await expect(
        main.getByRole("link", { name: "查看后续通知" }),
      ).toHaveCount(0);
      await expect(main.getByText("原文摘录", { exact: true })).toHaveCount(0);
      await expect(marks).toHaveText([notice.highlight]);
      await eventLink.click();
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.goto(detail);
      await expect(related.getByRole("link")).toHaveCount(2);
      const backlink = related.getByRole("link", { name: notice.title });
      await expect(backlink).toHaveAttribute(
        "href",
        `/notices/${notice.publicationId}`,
      );
      await expect(backlink).toContainText(notice.source);
      await expect(backlink.locator("time")).toHaveAttribute(
        "datetime",
        notice.publishedAt,
      );
      await backlink.click();
      await expect(page).toHaveURL(`/notices/${notice.publicationId}`);
    }
    const activityUpdates = `/notices/updates?${new URLSearchParams({ query: title, kind: "activity", view: "changes" })}`;
    await page.goto(activityUpdates);
    await expect(main.getByRole("article")).toHaveCount(0);

    // A cancellation supersedes the first announcement only while current.
    await db.query(
      `UPDATE "CampusItem" SET change='cancelled' WHERE "revisionId"=$1`,
      [second.revisionId],
    );
    await page.goto(activityUpdates);
    await expect(main.getByRole("article")).toHaveCount(1);
    await expect(eventLink).toBeVisible();
    await page.goto(`/notices/${first.publicationId}`);
    await expect(main.getByText("已取消", { exact: true })).toBeVisible();
    const originalLead = main.getByText(`摘要：${first.summary}`, {
      exact: true,
    });
    await expect(originalLead).toHaveCount(0);
    await expect(marks.filter({ hasText: second.highlight })).toHaveCount(0);
    await publish("观测台", "恢复观测", "观测照常进行。", 0);
    await page.reload();
    await expect(originalLead).toBeVisible();
    await expect(marks).toHaveText([first.highlight]);
    await expect(main.getByText("已取消", { exact: true })).toHaveCount(0);
  } finally {
    await db.query('DELETE FROM "PublicationSource" WHERE id=ANY($1)', [
      sources,
    ]);
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [youngId]);
    await db.end();
  }
});
