import { randomUUID } from "node:crypto";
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
    const path =
      "/news/campus?" +
      new URLSearchParams({ query: `${keyword} 西校区`, kind: "deadline" });
    await page.goto(path);
    const main = page.getByRole("main");
    await expect(main.getByRole("article")).toHaveCount(1);
    await expect(main.getByText("西校区图书馆", { exact: true })).toBeVisible();
    await main.getByRole("link", { name: item, exact: true }).click();
    await expect(main.getByRole("heading", { name: titles[0] })).toBeVisible();
    await expect(main.getByText("AI 摘要", { exact: true })).toBeVisible();
    await main.getByText("原文摘录", { exact: true }).click();
    await expect(main.getByRole("blockquote").first()).toContainText(
      "图书馆招募引导员",
    );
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
    await expect(main.getByText("招募志愿者", { exact: true })).toHaveCount(0);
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
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"startsAt","endsAt","endDay",locations,audiences,tags)
       VALUES ($1,1,$1||'-talk','activity','announcement','光谱成像讲座','讲座', '2027-01-09 02:00','2027-01-09 03:00',false,ARRAY['东校区图书馆'],'{}','{}'),
              ($1,2,$1||'-apply','deadline','announcement','实验室开放申请','申请',null,'2027-01-12 16:00',true,ARRAY['东校区'],'{}','{}')`,
      [open],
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
    const history = `/news/campus?${new URLSearchParams({ query, view: "changes" })}`;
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
