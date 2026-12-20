import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("campus questions use the same current, dated and folded evidence on both search surfaces", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const clientRunId = randomUUID();
  const host = "campus-search.example";
  const sources = ["university", "office"].map((organizationLevel, index) => ({
    id: `question-${clientRunId}-${index}`,
    name: index ? "学院" : "学校",
    organizationLevel,
    allowedHosts: [host],
  }));
  const ids = sources.map((source) => source.id);
  const observedAt = new Date().toISOString();
  const now = Date.parse(observedAt) + 8 * 3600000;
  const today = new Date(now).toISOString().slice(0, 10);
  const weekday = (new Date(now).getUTCDay() + 6) % 7;
  const shuttle = "高新园区班车运行时刻表";
  const application = "2027年本科生专项奖学金申报通知";
  const list = "本科生郭沫若奖学金获奖名单公示";
  const report = "本科生奖学金颁奖典礼顺利举行";
  const items = [
    { title: shuttle },
    { title: shuttle, sourceId: ids[1] },
    {
      title: "关于冬季出行的通知",
      bodyText: "高新校区通勤车将调整发车时间。",
      days: 29,
    },
    { title: "关于调整高新校区班车的通知", days: 30 },
    { title: "西校区校车调整通知" },
    { title: "高新校区校车时刻表（草案）", days: null },
    { title: "高新校区校车时刻表（内部）", publicationType: "other" },
    { title: "校园服务公告", rawMetadata: { internal: "高新校区校车" } },
    { title: "高新校区校车宣传活动圆满结束" },
    { title: application, days: 1 },
    { title: list },
    { title: report },
    { title: "研究生奖学金申请通知" },
    { title: "2026年本科生专项奖学金申报通知", days: 42 },
    { title: "量子讲座报名通知" },
    { title: "本科生期末考试通知", days: weekday + 1 },
    { title: "本科生补考通知", days: weekday + 7 },
    { title: "本科生考试报名通知", days: weekday + 8 },
    { title: "本科生考试须知", days: weekday, publicationType: "notice" },
    { title: "新生录取通知书设计展成功举办" },
    { title: "软件更新说明", summary: "版本号 v3%_build" },
    { title: "软件更新说明（测试）", summary: "版本号 v3XXbuild" },
    { title: "关于校园投票的通知", bodyText: "投票地点位于图书馆东侧。" },
    { title: "关于延长图书馆开放时间的通知", days: 4 },
    { title: "报名通知", summary: "最新通知", days: 15 },
  ].map(({ days = 0, ...item }, index) => ({
    sourceId: ids[0],
    publicationType: "news",
    ...item,
    ...(days === null
      ? {}
      : {
          publishedAt: new Date(now - days * 86400000)
            .toISOString()
            .slice(0, 10),
        }),
    canonicalUrl: `https://${host}/${clientRunId}/${index}`,
    revisionHash: createHash("sha256")
      .update(clientRunId + index)
      .digest("hex"),
    observedAt,
  }));
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const ingestion = await request.post(
      "/api/ingestion/publications/batches",
      {
        headers: {
          "X-Publication-Ingestion-Secret": "local-publication-workflow",
        },
        data: {
          protocolVersion: "1",
          producerVersion: "playwright",
          clientRunId,
          batchId: randomUUID(),
          observedAt,
          sources,
          items,
        },
      },
    );
    await expect(ingestion).toBeOK();

    const question = "请问，最近高新校区的班车怎么安排？";
    const params = { query: question, fold: "1" };
    const folded = await request.get("/api/publications", { params });
    await expect(folded).toBeOK();
    const { data, pagination } = await folded.json();
    expect(pagination.total).toBe(2);
    expect(data).toMatchObject([
      {
        publicationType: "notice",
        source: { id: ids[0] },
        revision: { title: shuttle },
        foldGroup: { siblingCount: 1 },
      },
      { revision: { title: items[2].title } },
    ]);
    const from = `/news?${new URLSearchParams(params)}`;
    for (const [locale, kind] of [
      ["zh-cn", "通知"],
      ["en-us", "Notice"],
    ]) {
      const result = await request.get("/api/search", {
        params: { query: question, locale, limit: 1 },
      });
      await expect(result).toBeOK();
      expect(result.headers()["cache-control"]).toContain("public");
      const response = await result.json();
      expect(response.query).toBe(question);
      expect(response.groups[0]).toEqual({
        type: "publications",
        items: [
          {
            id: `publication:${data[0].id}`,
            title: shuttle,
            description: `${kind} · ${today} · 学校`,
            href: `/news/${data[0].id}?${new URLSearchParams({ from })}`,
          },
        ],
      });
    }
    const manual = await request.get("/api/publications", {
      params: { ...params, type: "news", source: ids[0] },
    });
    await expect(manual).toBeOK();
    expect(await manual.json()).toMatchObject({
      pagination: { total: 1 },
      data: [{ revision: { title: items[8].title } }],
    });
    const anon = await request.get("/api/search", {
      params: { scope: "workspace", q: question },
    });
    await expect(anon).toBeOK();
    expect(anon.headers()["cache-control"]).toContain("no-store");
    expect((await anon.json()).groups).toMatchObject([
      {
        type: "publications",
        items: [{ title: shuttle }, { title: items[2].title }],
      },
    ]);

    for (const [q, titles] of [
      ["近7天高新校区校车通知", [shuttle]],
      ["Today Gaoxin Campus shuttle notices", [shuttle]],
      ["上周本科生的考试通知", [items[15].title, items[16].title]],
      ["最近有哪些量子讲座通知", [items[14].title]],
      ["我想知道本科生能申请哪些奖学金？", [application, items[13].title]],
      ["2027年本科生奖学金通知", [application]],
      ["本科生奖学金的新闻", [report]],
      ["帮我找一下郭奖的公示", [list]],
      ["本科生奖学金评选结果", [list]],
      ["最近图书馆开放时间", [items[23].title]],
      ["录取通知书", [items[19].title]],
      ["v3%_build", [items[20].title]],
      [items[12].canonicalUrl, [items[12].title]],
      ["高新校区 校车 未收录名称", []],
      ["不要高新校区的校车通知", []],
      ["2028 本科生 奖学金", []],
      ["校车 一 二 三 四 五 六", []],
    ] as const) {
      const news = await request.get("/api/publications", {
        params: { query: q, fold: "1" },
      });
      await expect(news).toBeOK();
      const current = await news.json();
      expect(
        current.data.map(
          (row: { revision: { title: string } }) => row.revision.title,
        ),
        q,
      ).toEqual(titles);
      const global = await request.get("/api/search", { params: { q } });
      await expect(global).toBeOK();
      const group = (await global.json()).groups.find(
        (g: { type: string }) => g.type === "publications",
      );
      expect(
        group?.items.map((item: { id: string }) => item.id) ?? [],
        q,
      ).toEqual(
        current.data.map((row: { id: string }) => `publication:${row.id}`),
      );
    }
    const recent = await request.get("/api/search", {
      params: { q: "最新通知", limit: 1, locale: "zh-cn" },
    });
    await expect(recent).toBeOK();
    expect((await recent.json()).groups[0].items[0].description).toContain(
      today,
    );
  } finally {
    await db.query(
      'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=ANY($1))',
      [ids],
    );
    await db.query('DELETE FROM "PublicationSource" WHERE id=ANY($1)', [ids]);
    await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId"=$1', [
      clientRunId,
    ]);
    await db.end();
  }
});
