import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.describe("campus questions", () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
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
  const national = "关于开展2026年度本科生国家奖学金评选工作的通知";
  const encouragement = "2026年研究生国家励志奖学金申报通知";
  const results = "2026年本科生国家奖学金评审结果公示";
  const autumn = "关于2026年秋季学期本科生选课的通知";
  const spring = "关于2026年春季学期本科生选课的通知";
  const guide = "本科生常见事务办理时间通知";
  const report = "本科生奖学金颁奖典礼顺利举行";
  const festival = "第3届校园影展";
  const original = "第３届校园影展";
  const undated = "校园摄影展圆满落幕";
  const invite = "学校2026年科技活动周邀请函";
  const summer = "软件学院夏令营报名通知";
  const openDay = "实验室开放日邀请函";
  const office = "本科生院学习方法讲座通知";
  const debate = "关于举办辩论赛活动的通知";
  const other = "关于举办人文交流周的通知";
  const seminar = "学术报告报名通知";
  const preview = "讲座预告｜从星光读懂银河系";
  const trailer = "东区讲座预告片上线";
  const eventPreview = "春季读书活动第二期预告";
  const internship = "高新校区实习岗位供需对接会";
  const opening = "实验室助理招聘启事";
  const collection = "摄影大赛作品征集令";
  const water = "东区停水通知";
  const building = "关于东校区部分楼宇停水的通知";
  const supply = "关于暂停供水的通知";
  const power = "高新校区停电通知";
  const items = [
    { title: shuttle, publicationType: "notice" },
    { title: shuttle, publicationType: "notice", sourceId: ids[1] },
    {
      publicationType: "notice",
      title: "关于冬季出行的通知",
      bodyText: "高新校区通勤车将调整发车时间。",
      days: 29,
    },
    {
      publicationType: "notice",
      title: "关于调整高新校区班车的通知",
      days: 30,
    },
    { publicationType: "notice", title: "西校区校车调整通知", days: 2 },
    {
      publicationType: "notice",
      title: "高新校区校车时刻表（草案）",
      days: null,
    },
    { title: "高新校区校车时刻表（内部）", publicationType: "other" },
    { title: "校园服务公告", rawMetadata: { internal: "高新校区校车" } },
    { title: "高新校区校车宣传活动圆满结束" },
    {
      title: application,
      publicationType: "notice",
      summary: "不得与国家奖学金同时申请。",
      days: 1,
    },
    {
      title: list,
      publicationType: "notice",
      summary: "曾获2026年国家奖学金的同学也在其中。",
    },
    { title: report },
    { publicationType: "notice", title: "研究生国家奖学金申请通知" },
    { title: national, publicationType: "notice", days: 42 },
    {
      publicationType: "notice",
      title: "量子讲座报名通知",
      bodyText: "东区大礼堂，欢迎参加。",
    },
    {
      publicationType: "notice",
      title: "本科生期末考试通知",
      days: weekday + 1,
    },
    { publicationType: "notice", title: "本科生补考通知", days: weekday + 7 },
    {
      publicationType: "notice",
      title: "本科生考试报名通知",
      days: weekday + 8,
    },
    { title: "本科生考试须知", days: weekday, publicationType: "notice" },
    { title: "新生录取通知书设计展成功举办" },
    { title: "软件更新说明", summary: "版本号 v3%_build" },
    { title: "软件更新说明（测试）", summary: "版本号 v3XXbuild" },
    {
      publicationType: "notice",
      title: "关于校园投票的通知",
      bodyText: "投票地点位于图书馆东侧。",
    },
    {
      publicationType: "notice",
      title: "关于延长图书馆开放时间的通知",
      days: 4,
    },
    {
      publicationType: "notice",
      title: "报名通知",
      summary: "最新通知",
      days: 15,
    },
    { title: "校园开放日新闻发布会顺利举行" },
    { title: "本科生院新闻采编培训圆满结束" },
    { title: "春季学期教务值班通知", days: null },
    { title: "春季学期教务值班通知", sourceId: ids[1] },
    { title: original, summary: festival, days: 45 },
    { title: festival, sourceId: ids[1], days: 45 },
    { title: festival, publicationType: "other", days: 45 },
    { title: festival, days: 60 },
    { title: "本月文化活动回顾", summary: festival },
    { title: results, publicationType: "notice", summary: national, days: 35 },
    { title: encouragement, publicationType: "notice", days: 15 },
    { title: autumn, publicationType: "notice", days: 40 },
    { title: spring, publicationType: "notice", days: 90 },
    {
      title: guide,
      publicationType: "notice",
      summary: "选课请参见教务处网站。",
    },
    { title: undated, days: null },
    { title: undated, sourceId: ids[1] },
    {
      title: invite,
      bodyText: "高新园区有开放实验室。",
      publicationType: "notice",
    },
    {
      title: invite,
      summary: "地点为高新校区。",
      sourceId: ids[1],
      publicationType: "notice",
    },
    {
      title: "苏州科技活动周邀请函",
      bodyText: "苏州校区。",
      publicationType: "notice",
    },
    {
      title: summer,
      publicationType: "notice",
      summary: "面向本科生，欢迎报名。",
    },
    {
      publicationType: "notice",
      title: "数学学院夏令营报名通知",
      summary: "面向研究生。",
    },
    { title: office, publicationType: "notice" },
    {
      title: openDay,
      bodyText: "东校区。",
      publicationType: "notice",
      days: 31,
    },
    { title: "东校区保密讲座通知", publicationType: "other" },
    {
      title: debate,
      publicationType: "notice",
      summary: "地点在东区图书馆。",
      days: 4,
    },
    {
      title: other,
      publicationType: "notice",
      summary: "东校区活动安排见附件。",
    },
    {
      publicationType: "notice",
      title: "东区学生活动中心维修公告",
      summary: "学术报告厅暂停使用。",
    },
    { title: seminar, publicationType: "notice", bodyText: "东校区图书馆。" },
    { title: "研究生会活动通知", publicationType: "notice" },
    { title: "研究生学术活动通知" },
    { title: "2026科技活动周精彩回顾" },
    { title: "关于校园开放日入场安排的通知" },
    {
      title: "选调生经验分享会",
      bodyText: "活动地点在高新园区。",
      publicationType: "notice",
    },
    {
      title: "摄影大赛之我的大学生活征稿开启",
      bodyText: "高新校区专场。",
      publicationType: "notice",
    },
    {
      publicationType: "notice",
      title: "摄影大赛入围名单公示",
      bodyText: "高新校区专场。",
    },
    {
      title: "摄影大赛征稿启事",
      bodyText: "东区专场。",
      publicationType: "notice",
    },
    {
      title: preview,
      bodyText: "东区大礼堂。",
      publicationType: "notice",
      days: 32,
    },
    {
      title: preview,
      sourceId: ids[1],
      summary: "东校区。",
      publicationType: "notice",
      days: 32,
    },
    { title: trailer },
    {
      title: eventPreview,
      bodyText: "地点在东区图书馆。",
      publicationType: "notice",
      days: 33,
    },
    { title: "新书预告", summary: "东校区学生活动中心。" },
    { title: internship, publicationType: "notice" },
    {
      title: opening,
      bodyText: "面向本科生，工作地点为高新园区。",
      publicationType: "notice",
    },
    { title: collection, bodyText: "东区专场。", publicationType: "notice" },
    { title: water, publicationType: "notice", days: 40 },
    { title: building, publicationType: "notice", days: 1 },
    { title: supply, bodyText: "东区理化大楼暂停供水。" },
    { title: "西区停水通知" },
    { title: "东区道路施工安排" },
    { title: "西区道路施工安排" },
    { title: "暑期实习岗位发布", days: 8 },
    { title: "东区供水便民服务及水表登记" },
    { title: power, publicationType: "notice" },
    { title: "会议纪要", summary: "落实习惯培养方案" },
    { title: "校园义卖报名", days: 6 },
    { title: "往届义卖指南", days: 30 },
    { title: "义卖照片存档", days: null },
    { title: "东区停水旧文", days: 1600 },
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
  test.beforeAll(async ({ request }) => {
    if (!connectionString)
      throw new Error("Missing isolated workflow database");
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
  });

  test.afterAll(async () => {
    if (!connectionString) return;
    const db = new Client({ connectionString });
    await db.connect();
    try {
      await db.query(
        'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=ANY($1))',
        [ids],
      );
      await db.query('DELETE FROM "PublicationSource" WHERE id=ANY($1)', [ids]);
      await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId"=$1', [
        clientRunId,
      ]);
    } finally {
      await db.end();
    }
  });

  test("a folded shuttle result keeps its source, locale and links", async ({
    request,
  }) => {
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
    const from = `/notices?${new URLSearchParams(params)}`;
    for (const [locale, kind] of [
      ["zh-cn", "公告"],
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
        viewAllHref: from,
        publicationRoutes: [{ type: "notice", href: from }],
        items: [
          {
            id: `publication:${data[0].id}`,
            title: shuttle,
            description: `${kind} · ${today} · 学校`,
            href: `/notices/${data[0].id}?${new URLSearchParams({ from })}`,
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
  });

  const questions: Record<string, [string, string[]][]> = {
    "date windows and freshness apply across subjects on both surfaces": [
      ["实习", [internship, "暑期实习岗位发布", "会议纪要"]],
      ["最近有哪些实习", [internship, "暑期实习岗位发布"]],
      ["最近有哪些实习通知", [internship]],
      ["最近哪里可以找实习", [internship, "暑期实习岗位发布"]],
      ["近7天实习", [internship]],
      ["最近义卖", ["校园义卖报名"]],
      ["最近 义卖", ["校园义卖报名"]],
      ["哪里有义卖", ["校园义卖报名", "往届义卖指南", "义卖照片存档"]],
      ["东区哪里要施工", ["东区道路施工安排"]],
      ["哪里可以找实习", [internship, "暑期实习岗位发布"]],
      ["东区停水", [water, building, supply, "东区停水旧文"]],
      ["东区哪里要停水", [water, building, supply, "东区停水旧文"]],
      ["东区 哪里要 停水", [water, building, supply, "东区停水旧文"]],
      ["请问东区哪儿会停水？", [water, building, supply, "东区停水旧文"]],
      ["最近东区哪里要停水", [building, supply]],
      ["最近东区哪些楼宇要停水", [building]],
      ["高新园区哪里将停电", [power]],
      ["东区哪里要停电", []],
      ["东区哪里不会停水", []],
      ["东区 未收录楼宇 哪里要停水", []],
    ],
    "shuttles, dates and event previews match on both search surfaces": [
      ["近7天高新校区校车通知", [shuttle]],
      [
        "高新校区的校车时刻表在哪里看？",
        [shuttle, items[3].title, items[2].title, items[5].title],
      ],
      ["最近高新校区班车时间有变化吗", [shuttle, items[2].title]],
      [
        "请问最近有没有学校班车调整的消息",
        [shuttle, items[4].title, items[2].title],
      ],
      ["想看看最近有关高新校区班车时间的通知", [shuttle, items[2].title]],
      ["Today Gaoxin Campus shuttle notices", [shuttle]],
      ["上周本科生的考试通知", [items[15].title, items[16].title]],
      ["最近有哪些量子讲座通知", [items[14].title]],
      ["东校区有哪些讲座通知？", [items[14].title, preview]],
      ["东校区有哪些活动通知", [debate, eventPreview, other]],
      ["东校区的讲座预告", [preview]],
      ["东区 讲座预告", [preview]],
      ["最近东校区的讲座预告", []],
      ["讲座预告片", [trailer]],
      ["东校区的活动预告", [eventPreview]],
      ["东区有哪些春季读书活动预告", [eventPreview]],
      ["西校区的春季读书活动预告", []],
      ["高新校区的实习岗位对接会通知", [internship]],
      ["高新园区有哪些实习岗位供需对接会", [internship]],
      ["本科生有哪些招聘启事", [opening]],
      ["高新校区的实验室助理招聘启事", [opening]],
      ["东区的实验室助理招聘启事", []],
      ["东校区有哪些摄影大赛征集令", [collection]],
      ["东区的征集令通知", [collection]],
      ["东区的绘画大赛征集令", []],
    ],
    "invitations keep the requested campus, event and audience on both surfaces":
      [
        ["东校区的学术报告通知", [seminar]],
        ["有哪些学术报告？", [seminar]],
        ["最近有哪些校园开放日可以报名", []],
        ["本月关于图书馆的学术报告通知", [seminar]],
        ["研究生会活动通知", ["研究生会活动通知"]],
        ["2026科技活动周", ["2026科技活动周精彩回顾"]],
        ["最近东区的量子讲座通知", [items[14].title]],
        ["最近 量子讲座", [items[14].title]],
        ["量子讲座 今天", [items[14].title]],
        ["上周 量子讲座", []],
        ["最近 开放日邀请函", []],
        ["高新校区的科技活动周邀请函", [invite]],
        ["2026年高新园区科技活动周邀请函", [invite]],
        ["高新校区有哪些邀请函通知", [invite]],
        ["东区的邀请函", [openDay]],
        ["东校区最近有哪些邀请函", []],
        ["高新校区有哪些分享会通知", ["选调生经验分享会"]],
        ["高新园区的选调生经验分享会通知", ["选调生经验分享会"]],
        ["高新校区的摄影大赛征稿通知", ["摄影大赛之我的大学生活征稿开启"]],
        ["高新校区有哪些征稿通知", ["摄影大赛之我的大学生活征稿开启"]],
        ["东校区的摄影大赛征稿启事", ["摄影大赛征稿启事"]],
        ["高新校区的摄影大赛征稿启事", []],
        ["高新校区有哪些数学分享会通知", []],
        ["不要高新校区的分享会通知", []],
        ["高新校区2027年科技活动周邀请函", []],
        ["有没有面向本科生的夏令营通知", [summer]],
        ["本科生有哪些夏令营可以报名", [summer]],
        ["请问，面向本科生的夏令营报名通知有哪些？", [summer]],
        ["关于开放日的邀请函", [openDay]],
        ["东校区最近有哪些开放日邀请函", []],
        ["本科生院学习方法讲座通知", [office]],
        ["东校区有哪些未收录的讲座通知", []],
        ["不要东校区的量子讲座通知", []],
      ],
    "awards and courses keep the requested term, audience and action on both surfaces":
      [
        ["我想知道本科生能申请哪些奖学金？", [application, items[13].title]],
        ["有没有面向本科生的奖学金申请通知", [application, national]],
        ["本科生国家奖学金申请通知", [national]],
        ["国家奖学金申请截止时间", [items[12].title, national]],
        ["本科生国家奖学金申请截止日期", [national]],
        ["研究生国家励志奖学金申请通知", [encouragement]],
        ["2026年度本科生国家奖学金申请通知", [national]],
        ["2027年本科生专项奖学金申请通知", [application]],
        ["2026年本科生国家奖学金评选结果", [results]],
        ["关于2026年本科生国家奖学金评选结果的公示", [results]],
        ["2026 年本科生国家奖学金评选结果", [results]],
        ["2027年本科生国家奖学金评选结果", []],
        ["2026年秋季本科生选课通知", [autumn]],
        ["本科生选课时间是什么时候", [autumn, spring, guide]],
        ["本科生奖学金申请截止时间", [application, items[13].title]],
        ["学校里近期有哪些本科生奖学金可以申请呀？", [application]],
        [
          "undergraduate scholarship applications",
          [application, items[13].title],
        ],
        ["2027年本科生奖学金通知", [application]],
        ["本科生奖学金的新闻", [report]],
        ["帮我找一下郭奖的公示", [list]],
        ["近期关于郭沫若奖学金评选的公示", [list]],
        ["本科生奖学金评选结果", [list, results]],
        ["本科生评选奖学金的公示", [list, results]],
      ],
    "literal searches and unsupported qualifiers agree on both surfaces": [
      ["最近图书馆开放时间", [items[23].title]],
      ["录取通知书", [items[19].title]],
      ["新闻发布会", [items[25].title]],
      ["本科生院新闻", [items[26].title]],
      ["v3%_build", [items[20].title]],
      [items[12].canonicalUrl, [items[12].title]],
      ["高新校区 校车 未收录名称", []],
      ["不要高新校区的校车通知", []],
      ["校车和奖学金都不要", []],
      ["本科生国家励志奖学金申请通知", []],
      ["面向本科生的未收录奖学金申请通知", []],
      ["2026年本科生国家奖学金不要公示", []],
      ["明天高新校区的校车几点发车？", []],
      ["2028 本科生 奖学金", []],
      ["校车 一 二 三 四 五 六", []],
    ],
  };
  for (const [label, examples] of Object.entries(questions)) {
    test(label, async ({ request }) => {
      for (const [q, titles] of examples) {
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
    });
  }

  test("literal, ranked and dated category pages choose the same reprints", async ({
    request,
  }) => {
    // Plain keyword searches can still find a name in a summary, even
    // when that name isn't the subject of a call for applications.
    const mentions = await request.get("/api/publications", {
      params: { query: "国家奖学金", fold: "1" },
    });
    await expect(mentions).toBeOK();
    expect(
      (await mentions.json()).data.map(
        (row: { revision: { title: string } }) => row.revision.title,
      ),
    ).toContain(application);

    // The university original contains a full-width digit and only matches
    // in its summary. Its reprint supplies the title score for the group.
    const ranking = [
      {
        revision: { title: original },
        source: { id: ids[0] },
        foldGroup: { siblingCount: 1 },
      },
      { revision: { title: festival } },
      { revision: { title: "本月文化活动回顾" } },
    ];
    for (const page of [1, 2, 3, 4]) {
      const result = await request.get("/api/publications", {
        params: { query: festival, fold: "1", pageSize: 1, page },
      });
      await expect(result).toBeOK();
      expect(await result.json()).toMatchObject({
        pagination: { total: 3, totalPages: 3, page },
        data: ranking.slice(page - 1, page),
      });
    }
    // The university copy wins even though only its reprint is dated.
    // A full dated first page still counts this group and the older archive.
    const category = { query: "新闻", fold: "1" };
    const first = await request.get("/api/publications", {
      params: { ...category, pageSize: 5 },
    });
    const archive = await request.get("/api/publications", {
      params: { ...category, pageSize: 50 },
    });
    await expect(first).toBeOK();
    await expect(archive).toBeOK();
    const all = (await archive.json()).data;
    expect(all).toContainEqual(
      expect.objectContaining({
        source: expect.objectContaining({ id: ids[0] }),
        revision: expect.objectContaining({
          title: undated,
          publishedAt: null,
        }),
        foldGroup: { siblingCount: 1 },
      }),
    );
    expect(await first.json()).toMatchObject({
      data: all.slice(0, 5),
      pagination: { total: all.length },
    });
    for (const [type, query, recent] of [
      ["news", "校园新闻", "最近的校园新闻"],
      ["notice", "通知", "学校最近有什么通知"],
    ] as const) {
      const page = async (filters: Record<string, string>) => {
        const result = await request.get("/api/publications", {
          params: { pageSize: 5, ...filters, fold: "1" },
        });
        await expect(result).toBeOK();
        return (await result.json()).data.map((row: { id: string }) => row.id);
      };
      const expected = await page({ type });
      expect(expected).toHaveLength(5);
      expect(await page({ query })).toEqual(expected);
      expect(await page({ type, query })).toEqual(expected);
      const response = await request.get("/api/search", {
        params: { q: recent, limit: 5, locale: "zh-cn" },
      });
      await expect(response).toBeOK();
      const group = (await response.json()).groups[0];
      expect(group.type).toBe("publications");
      expect(group.items[0].description).toContain(today);
      const scene = type === "notice" ? "/notices" : "/news";
      const from = `${scene}?${new URLSearchParams({ query: recent, fold: "1" })}`;
      expect(group.publicationRoutes).toEqual([{ type, href: from }]);
      expect(group.viewAllHref).toBe(from);
      for (const item of group.items) {
        const url = new URL(item.href, response.url());
        expect(url.pathname).toMatch(new RegExp(`^${scene}/[^/]+$`));
        expect(url.searchParams.get("from")).toBe(from);
      }
      const latest = await page({
        query: type === "notice" ? "最新通知" : "最新新闻",
      });
      expect(group.items.map((item: { id: string }) => item.id)).toEqual(
        latest.map((id: string) => `publication:${id}`),
      );
      // Category-only searches must fill the remainder from older dates
      // and retain undated reprint representatives in small archives.
      for (const limit of [5, 25]) {
        const news = await page({ type, pageSize: String(limit) });
        const search = await request.get("/api/search", {
          params: { q: query, limit },
        });
        await expect(search).toBeOK();
        const rows = (await search.json()).groups[0].items;
        expect(rows.map((item: { id: string }) => item.id)).toEqual(
          news.map((id: string) => `publication:${id}`),
        );
      }
    }
  });
});
