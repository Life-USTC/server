import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const keywords = "/api/workspace/notice-keywords";
const topicMedia = "application/vnd.life-ustc.publications+json";
const withTopics = { headers: { Accept: topicMedia } };
const inbox = "/api/workspace/notifications";
const batches = "/api/ingestion/publications/batches";
const headers = {
  "X-Publication-Ingestion-Secret": "local-publication-workflow",
};
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

test("classification, topic history and subscriptions follow the current public revision", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const clientRunId = randomUUID();
  const host = "notice-keywords.example";
  const sourceId = `topics-${clientRunId}`;
  const copySource = `copy-${clientRunId}`;
  const sources = [sourceId, copySource];
  const time = Date.now();
  const run = {
    protocolVersion: "1",
    producerVersion: "playwright",
    clientRunId,
    sources: [
      {
        id: sourceId,
        name: "Campus",
        organizationLevel: "university",
        allowedHosts: [host],
      },
      { id: copySource, name: "Reprints", allowedHosts: [host] },
    ],
    observedAt: new Date(time).toISOString(),
  };
  const original = {
    sourceId,
    title: "高新园区班车运行时刻表更新啦",
    publicationType: "news",
    canonicalUrl: `https://${host}/shuttle`,
    observedAt: run.observedAt,
    publishedAt: run.observedAt,
    bodyText: "东区发车时间见下表",
    revisionHash: "1".repeat(64),
  };
  const instructions = {
    ...original,
    title: "新生入学须知",
    bodyText: "本科生请按时到高新校区报到。",
    canonicalUrl: `https://${host}/enrolment`,
    revisionHash: "a".repeat(64),
  };
  const first = {
    ...run,
    batchId: randomUUID(),
    items: [original, instructions],
  };
  expect((await request.get(keywords)).status()).toBe(401);
  expect(
    (
      await request.put(keywords, {
        data: { keyword: "校车", subscribed: true },
      })
    ).status(),
  ).toBe(401);
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  await expect(
    await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const feed = async (params: Record<string, boolean> = {}) => {
    const response = await request.get(inbox, {
      params: { pageSize: 100, ...params },
    });
    await expect(response).toBeOK();
    const { data } = await response.json();
    return data.filter(
      (row: { kind: string }) => row.kind === "keyword_notice",
    );
  };
  const unread = async () => {
    const shell = await request.get("/_internal/shell-bootstrap");
    await expect(shell).toBeOK();
    return (await shell.json()).navigation.unreadActivityNotificationsCount;
  };
  const saved = ["校车", "高新校区", "奖学金", "a%_营"];
  await db.connect();
  try {
    const ingested = await request.post(batches, { headers, data: first });
    await expect(ingested).toBeOK();
    const [{ publicationId, revisionId }, guide] = (await ingested.json())
      .results;
    const detail = `/api/publications/${publicationId}`;
    const derived = {
      publicationType: "notice",
      topics: ["校车", "东校区", "高新校区"],
    };
    const legacy = await request.get(detail);
    expect(legacy.headers().vary).toContain("Accept");
    expect(legacy.headers()["content-type"]).toContain("application/json");
    expect(await legacy.json()).not.toHaveProperty("topics");
    const plain = await request.get("/api/publications", {
      headers: { Accept: `application/json, ${topicMedia};q=0.3` },
      params: { source: sourceId, keyword: "班车" },
    });
    const plainRows = (await plain.json()).data;
    expect(plainRows).toHaveLength(1);
    expect(plainRows[0]).not.toHaveProperty("topics");
    const enriched = await request.get(detail, withTopics);
    expect(enriched.headers().vary).toContain("Accept");
    expect(enriched.headers()["content-type"]).toContain(topicMedia);
    expect(await enriched.json()).toMatchObject(derived);
    const snapshot = async () =>
      (
        await db.query(
          `SELECT p."lastSeenAt", p."currentRevisionId", r."revisionHash", r."publicationType",
      (SELECT count(*) FROM "PublicationEventOutbox" WHERE "aggregateId"=p.id) AS events
      FROM "Publication" p JOIN "PublicationRevision" r ON r.id=p."currentRevisionId" WHERE p.id=$1`,
          [publicationId],
        )
      ).rows[0];
    const before = await snapshot();
    expect(before).toMatchObject({
      currentRevisionId: revisionId,
      revisionHash: original.revisionHash,
      publicationType: "news",
    });
    // A fresh batch carrying the original crawler type must not undo the
    // effective type, change immutable content or generate a second event.
    const repeated = await request.post(batches, {
      headers,
      data: { ...first, batchId: randomUUID() },
    });
    await expect(repeated).toBeOK();
    expect((await repeated.json()).results).toMatchObject([
      { status: "unchanged", revisionId, publicationId },
      {
        status: "unchanged",
        revisionId: guide.revisionId,
        publicationId: guide.publicationId,
      },
    ]);
    expect(await snapshot()).toEqual(before);
    expect(await (await request.get(detail, withTopics)).json()).toMatchObject(
      derived,
    );
    const {
      rows: [removed],
    } = await db.query(
      `DELETE FROM "PublicationAnalysis" WHERE "revisionId"=$1 RETURNING version`,
      [revisionId],
    );
    // A previous tick may have exhausted the tail while older work
    // above its saved position is missing. It must check the entire archive.
    const { getPlatformProxy } = await import("wrangler");
    const worker = await getPlatformProxy<Cloudflare.Env>({
      configPath: "wrangler.dev.jsonc",
      remoteBindings: false,
      persist: { path: ".agent-work/playwright/v3" },
    });
    try {
      await worker.env.PUBLIC_CACHE.put(
        `publication-analysis:complete:v${removed.version}`,
        JSON.stringify({ before: "!" }),
      );
    } finally {
      await worker.dispose();
    }
    await db.query(
      `UPDATE "Publication" SET "publicationType"='news' WHERE id IN ($1,$2)`,
      [publicationId, guide.publicationId],
    );
    // A first-generation analysis can already have topics but miss the
    // instructional nature of a headline. Recover it alongside missing rows.
    await db.query(
      `UPDATE "PublicationAnalysis" SET version=1,"embeddingVersion"=1 WHERE "revisionId"=$1`,
      [guide.revisionId],
    );

    // Place v2 invitations on both sides of the scheduler's page boundary.
    // Two talks published at Shanghai midnight straddle that calendar day.
    // Revisit recruiting sessions from v2 and v3 and previews from v2–v4.
    // Leave unrelated analyses, a future analysis and a withdrawal alone.
    await db.query(
      `WITH publications AS (
        INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,summary,"publishedAt","publicationType","updatedAt")
        SELECT $1::text||'-'||n, $1, 'https://notice.example/'||n,
          CASE WHEN n IN (1,8,9,10) THEN '高新校区科技活动周邀 请 函'
            WHEN n IN (11,12) THEN '青年讲坛'
            WHEN n=13 THEN '摄影大赛征 稿开启'
            WHEN n=14 THEN '推免生接收办 法'
            WHEN n=15 THEN '研讨班系列讲座'
            WHEN n=16 THEN '值年返校活动明 日 开启'
            WHEN n=17 THEN '【5月1日下午3点】春季校园招 聘 会'
            WHEN n=18 THEN '【5月2日10:30】校园双选会'
            WHEN n=20 THEN '高新校区讲座预 告'
            WHEN n=21 THEN '一周活动抢 先 知【5.1-5.7】'
            WHEN n=22 THEN '摄影作品征 集 令'
            WHEN n=23 THEN '大学医院招 聘 启 事'
            WHEN n=24 THEN '就在5月1日，高新校区实习岗位供需对 接 会！'
            WHEN n=26 THEN '高 新 专 场｜讲座预告'
            WHEN n=27 THEN '秋季讲座预 告'
            WHEN n=7 THEN '暑期调研活动报名' ELSE '历史报道' END,
          CASE WHEN n=7 THEN '获得国家奖学金者优先'
            WHEN n=11 THEN '报告时间：5月1日 报告地点：学术厅'
            WHEN n=12 THEN '报告时间：4月30日 报告地点：学术厅'
            WHEN n=14 THEN '申请材料见附件'
            WHEN n=17 THEN '公司福利：餐补、班车、员工宿舍'
            WHEN n=27 THEN '上次在东区举行的讲座广受好评。本次在高新校区。'
            WHEN n=15 THEN 'Speaker: Li Time: 5月2日 Room: 1301' END,
          TIMESTAMP '2026-04-30 16:00:00',
          CASE WHEN n IN (7,8,26,27) THEN 'notice' ELSE 'news' END::"PublicationType", now()
        FROM generate_series(1,407) n RETURNING id
      )
      INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt","publicationType","isTombstone")
      SELECT id,id,repeat('b',64),now(),'news',id=$1||'-2' FROM publications`,
      [copySource],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId"=id WHERE "sourceId"=$1`,
      [copySource],
    );
    await db.query(
      `INSERT INTO "PublicationAnalysis"("revisionId",version,topics,"keywordText")
       VALUES ($1||'-1',$2,'{}','future'), ($1||'-9',2,'{高新校区}','高新校区科技活动周邀 请 函'),
         ($1||'-11',2,'{}','青年讲坛\n报告时间:5月1日 报告地点:学术厅'),
         ($1||'-12',2,'{}','青年讲坛\n报告时间:4月30日 报告地点:学术厅'),
         ($1||'-13',2,'{}','摄影大赛征 稿开启'),
         ($1||'-14',2,'{推免}','推免生接收办 法\n申请材料见附件'),
         ($1||'-15',2,'{}','研讨班系列讲座\nspeaker: li time: 5月2日 room: 1301'),
         ($1||'-16',2,'{}','值年返校活动明 日 开启'),
         ($1||'-17',3,'{校车,住宿}','【5月1日下午3点】春季校园招 聘 会\n公司福利:餐补、班车、员工宿舍'),
         ($1||'-18',2,'{}','【5月2日10:30】校园双选会'),
         ($1||'-19',3,'{}','历史报道'),
         ($1||'-20',2,'{高新校区}','高新校区讲座预 告'),
         ($1||'-21',3,'{}','一周活动抢 先 知【5.1-5.7】'),
         ($1||'-22',4,'{}','摄影作品征 集 令'),
         ($1||'-23',4,'{}','大学医院招 聘 启 事'),
         ($1||'-24',4,'{高新校区}','就在5月1日,高新校区实习岗位供需对 接 会!'),
         ($1||'-25',4,'{}','历史报道'),
         ($1||'-26',4,'{}','高 新 专 场|讲座预告'),
         ($1||'-27',2,'{东校区,高新校区}','秋季讲座预 告\n上次在东区举行的讲座广受好评。本次在高新校区。'),
         ($1||'-7',2,'{奖学金}','暑期调研活动报名\n获得国家奖学金者优先'),
         ($1||'-10',2,'{高新校区}','高新校区科技活动周邀 请 函'),
         ($1||'-8',2,'{高新校区}','高新校区科技活动周邀 请 函'), ($1||'-100',2,'{}','历史报道')`,
      [copySource, removed.version + 1],
    );

    for (const keyword of [
      "班车",
      "高新园区",
      "奖学金",
      " Ａ％＿营 ",
      "校车",
    ]) {
      await expect(
        await request.put(keywords, { data: { keyword, subscribed: true } }),
      ).toBeOK();
    }
    const list = await request.get(keywords);
    expect(list.headers()["cache-control"]).toContain("no-store");
    expect(await list.json()).toEqual({ keywords: saved });
    expect(await (await other.get(keywords)).json()).toEqual({ keywords: [] });

    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(
        await request.get("/__scheduled", { params: { cron: "*/10 * * * *" } }),
      ).toBeOK();
      expect(await snapshot()).toEqual(before);
      expect(
        await (await request.get(detail, withTopics)).json(),
      ).toMatchObject(derived);
      const recovered = await request.get(
        `/api/publications/${guide.publicationId}`,
        withTopics,
      );
      await expect(recovered).toBeOK();
      // Reclassification keeps a completed embedding. A missing analysis
      // re-enters the embedding backlog independently of the classifier.
      const markers = await db.query(
        `SELECT "revisionId","embeddingVersion" FROM "PublicationAnalysis"
         WHERE "revisionId" IN ($1,$2) ORDER BY "embeddingVersion" NULLS LAST`,
        [guide.revisionId, revisionId],
      );
      expect(markers.rows).toEqual([
        { revisionId: guide.revisionId, embeddingVersion: 1 },
        { revisionId, embeddingVersion: null },
      ]);
      const archive = await db.query(
        `SELECT a.version, count(*)::int AS revisions, min(p.id) AS id,
           count(*) FILTER (WHERE p."publicationType"='notice')::int AS notices,
           count(*) FILTER (WHERE a.topics && ARRAY['校车','住宿'])::int AS services,
           count(*) FILTER (WHERE '奖学金'=ANY(a.topics))::int AS scholarships,
           count(*) FILTER (WHERE p.id IN ($1||'-26',$1||'-27') AND a.topics=ARRAY['高新校区'])::int AS venues
         FROM "Publication" p LEFT JOIN "PublicationAnalysis" a ON a."revisionId"=p."currentRevisionId"
         WHERE p."sourceId"=$1 GROUP BY a.version ORDER BY a.version`,
        [copySource],
      );
      expect(archive.rows).toMatchObject([
        { version: 2, revisions: 2, notices: 1 },
        { version: 3, revisions: 1, id: `${copySource}-19` },
        { version: 4, revisions: 1, id: `${copySource}-25` },
        {
          version: removed.version,
          revisions: 401,
          notices: 17,
          venues: 2,
          services: 0,
          scholarships: 0,
        },
        {
          version: removed.version + 1,
          revisions: 1,
          id: `${copySource}-1`,
          notices: 0,
        },
        { version: null, revisions: 1, id: `${copySource}-2` },
      ]);
      expect(await recovered.json()).toMatchObject({
        publicationType: "notice",
        topics: ["高新校区", "本科生"],
      });
    }
    const history = await request.get("/api/publications", {
      ...withTopics,
      params: { source: sourceId, type: "notice", keyword: "班车", fold: 1 },
    });
    await expect(history).toBeOK();
    expect(history.headers()["content-type"]).toContain(topicMedia);
    expect(history.headers().vary).toContain("Accept");
    expect((await history.json()).data).toEqual([
      expect.objectContaining({ ...derived, id: publicationId }),
    ]);
    expect(await feed()).toEqual([]);
    const baseline = await unread();
    const change = {
      ...original,
      title: "关于本科生奖学金申请的通知",
      bodyText: "高新校区专场，请按时提交。",
      canonicalUrl: `https://${host}/apply`,
      revisionHash: "2".repeat(64),
    };
    const reprint = {
      ...change,
      sourceId: copySource,
      canonicalUrl: `https://${host}/copy`,
    };
    const others = [
      {
        title: "我校成功举办本科生奖学金颁奖典礼",
        bodyText: "近日师生代表出席典礼，获奖者发表感言。",
        publicationType: "notice",
      },
      {
        title: "返校车辆通行管理通知",
        bodyText: "联系地址：中国科学技术大学东区。",
      },
      { title: "关于奖学金的通知", publishedAt: null },
      {
        title: "高新校区班车调整通知",
        publishedAt: new Date(time - 86400000).toISOString(),
      },
      { title: "关于奖学金的公告", publicationType: "other" },
      {
        title: "关于实验营的安排",
        bodyText:
          "请各位同学报名参加Ａ％＿营。申请条件和报名截止时间如下，请在周五前提交。",
      },
      {
        title: "关于实验营的安排（第二轮）",
        summary: "同学们可以申请ABC营。",
        publicationType: "notice",
      },
      { title: original.title },
      {
        title: "关于校友纪念展的通知",
        bodyText: "曾捐赠爱心奖学金，支持优秀本科生及研究生培养。欢迎参观！",
      },
      {
        title: "关于校车停运的公告",
        publishedAt: new Date(time + 86400000).toISOString(),
      },
      { title: "科学营报名即将截止" },
      { title: "仪器使用培训交流会", publicationType: "notice" },
      { title: "校园招聘简章", bodyText: "公司福利含免费班车、员工食堂。" },
      { title: "一周要闻 | 高新校区停电通知、奖学金名单" },
      { title: "关于道路施工的通告", bodyText: "原校车队院内道路封闭。" },
      { title: "周六考试相关事宜" },
      {
        title: "校园摄影作品征集启动",
        bodyText: "欢迎师生在截止日期前提交原创作品。",
      },
    ].map((fields, i) => ({
      ...original,
      bodyText: "",
      ...fields,
      canonicalUrl: `https://${host}/${i}`,
      revisionHash: (i + 3).toString(16).padStart(64, "0"),
    }));
    const batch = {
      ...run,
      batchId: randomUUID(),
      items: [change, reprint, ...others],
    };
    const next = await request.post(batches, { headers, data: batch });
    await expect(next).toBeOK();
    const receipt = await next.json();
    const [application, copy, report, traffic, , , hidden, camp] =
      receipt.results;
    expect(receipt.results).toHaveLength(batch.items.length);
    for (const result of receipt.results)
      expect(result.publicationId).toBeTruthy();
    const notices = await request.get("/api/publications", {
      params: { source: sourceId, type: "notice" },
    });
    await expect(notices).toBeOK();
    const titles = (await notices.json()).data.map(
      (row: { revision: { title: string } }) => row.revision.title,
    );
    expect(titles).toEqual(
      expect.arrayContaining([
        "科学营报名即将截止",
        "仪器使用培训交流会",
        "校园招聘简章",
        "周六考试相关事宜",
        "校园摄影作品征集启动",
      ]),
    );
    expect(titles).not.toContain("一周要闻 | 高新校区停电通知、奖学金名单");
    expect(
      await (await request.post(batches, { headers, data: batch })).json(),
    ).toEqual(receipt);
    expect(
      await (
        await request.get(
          `/api/publications/${report.publicationId}`,
          withTopics,
        )
      ).json(),
    ).toMatchObject({
      publicationType: "news",
      topics: ["本科生", "奖学金"],
    });
    expect(
      await (
        await request.get(
          `/api/publications/${traffic.publicationId}`,
          withTopics,
        )
      ).json(),
    ).toMatchObject({ topics: [] });
    expect(
      (await request.get(`/api/publications/${hidden.publicationId}`)).status(),
    ).toBe(404);
    const custom = await request.get("/api/publications", {
      params: { source: sourceId, type: "notice", keyword: "a%_营" },
    });
    expect((await custom.json()).data).toEqual([
      expect.objectContaining({ id: camp.publicationId }),
    ]);
    const items = await feed();
    expect(items).toHaveLength(2);
    const item = items.find(
      (row: { title: string }) => row.title === change.title,
    );
    expect(item).toMatchObject({
      href: `/news/${application.publicationId}`,
      readAt: null,
      sourceId: application.publicationId,
    });
    expect(item.body).toContain("奖学金");
    expect(item.body).toContain("高新校区");
    expect(await unread()).toBe(baseline + 2);
    expect(await feed({ delivery: true })).toEqual([]);
    expect(
      JSON.stringify((await (await other.get(inbox)).json()).data),
    ).not.toContain(item.id);
    const read = `${inbox}/${encodeURIComponent(item.id)}/read`;
    expect((await other.post(read)).status()).toBe(404);
    await expect(await request.post(read)).toBeOK();
    const [remaining] = await feed({ unread: true });
    expect(remaining.sourceId).toBe(camp.publicationId);
    expect(await unread()).toBe(baseline + 1);
    const timestamp = (await feed()).find(
      (n: { id: string }) => n.id === item.id,
    ).readAt;
    expect(timestamp).toBeTruthy();
    await expect(await request.post(read)).toBeOK();
    // Withdraw the representative and remove the literal phrase on a new revision.
    const observedAt = new Date(time + 2000).toISOString();
    const edit = await request.post(batches, {
      headers,
      data: {
        ...run,
        observedAt,
        batchId: randomUUID(),
        items: [
          {
            sourceId,
            canonicalUrl: change.canonicalUrl,
            tombstone: true,
            observedAt,
            revisionHash: "e".repeat(64),
          },
          {
            ...others[5],
            bodyText: "新安排见附件。",
            observedAt,
            revisionHash: "f".repeat(64),
          },
        ],
      },
    });
    await expect(edit).toBeOK();
    expect(await feed()).toEqual([
      expect.objectContaining({
        id: item.id,
        href: `/news/${copy.publicationId}`,
        readAt: timestamp,
      }),
    ]);
    expect(await unread()).toBe(baseline);
    for (const keyword of ["高新校区", "奖学金"]) {
      await expect(
        await request.put(keywords, { data: { keyword, subscribed: false } }),
      ).toBeOK();
    }
    expect(await feed()).toEqual([]);
    expect((await request.post(read)).status()).toBe(404);
    await expect(
      await request.put(keywords, {
        data: { keyword: "奖学金", subscribed: true },
      }),
    ).toBeOK();
    expect(await feed()).toEqual([]);
  } finally {
    await db.query(`DELETE FROM "UserNoticeRead" WHERE "userId"=$1`, [user.id]);
    await db.query(
      `DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword=ANY($2::text[])`,
      [user.id, saved],
    );
    await db.query(
      `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=ANY($1::text[]))`,
      [sources],
    );
    await db.query(`DELETE FROM "PublicationSource" WHERE id=ANY($1::text[])`, [
      sources,
    ]);
    await db.query(`DELETE FROM "IngestionRun" WHERE "clientRunId"=$1`, [
      clientRunId,
    ]);
    await db.end();
    await other.dispose();
  }
});

test("instruction and award alerts exclude reports and incidental credentials", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const host = "instructions.example";
  const sourceId = `instructions-${clientRunId}`;
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const followed = ["校车", "奖学金", "本科生", "高新校区"];
  await db.connect();
  try {
    for (const keyword of followed) {
      await expect(
        await request.put(keywords, { data: { keyword, subscribed: true } }),
      ).toBeOK();
    }
    const observedAt = new Date().toISOString();
    const exam = "校内考点研考须知";
    const award = "研究生专项奖评选启动";
    const call = "关于本学期资助工作的通知";
    const report = "我校硕士研究生招生考试顺利举行";
    const credentials = "关于优秀毕业生评选的通知";
    const hiring = "校园招聘宣讲会通知";
    const guide = "开放课题申请指南";
    const recap = "观赛须知发布会圆满结束";
    const advice = "早餐原则与注意事项";
    const interview = "线上面试注意事项";
    const abbreviated = "关于院长奖评选的通知";
    const summer = "@大一、大二同学，欢迎报名夏令营";
    const credits = "春季学期本科生竞赛成果申报及成绩选择";
    const countdown = "高新校区体育节报名倒计时";
    const feature = "中科大一学生在比赛中获佳绩";
    const invitation = "中国科学技术大学2026年科技活动周邀请函";
    const ceremony = "邀请函｜本科生毕业典礼";
    const direct = "您收到一封高新校区讲坛的邀请函，请注意查收";
    const jobFair = "校园招聘会邀请函（高新校区专场）";
    const visit = "暑期调研活动邀请函";
    const received = "我校学子收到国际学术会议邀请函";
    const writing = "如何撰写英文会议邀请函";
    const review = "活动回顾｜高新校区暑期开放日邀请函";
    const submission = "高新校区摄影大赛征稿开启！";
    const admission = "接收外校推荐免试硕士生办法";
    const paper = "青年讲坛｜催化剂设计";
    const sharing = "选调生经验分享会";
    const past = "春季学术沙龙";
    const recapTalk = "讲座回顾｜开放科学";
    const missing = "报告场地咨询";
    const unknown = "交流活动一览";
    const invalid = "科学交流日";
    const placeholder = "报告场地登记";
    const minutes = "讨论组纪要";
    const record = "工作坊记录";
    const seminar = "偏微分方程系列报告";
    const returning = "值年返校活动明日开启！";
    const agenda = "课题组日程记录";
    const late = "代数研讨班";
    const recruiting = "【11月11日下午3点】企业校园招聘会";
    const session = "6月9日10:30、19：00，校园宣讲会火热来袭";
    const benefits = "春季招聘岗位申请通知";
    const shuttle = "校园双选会交通安排通知";
    const dorm = "就业宣讲交流会报名通知";
    const hiringAdvice = "【5月6日上午9点】如何准备春季招聘会";
    const commute = "校园招聘信息发布通知";
    const lodging = "【2026年5月1日上午9点30分】春季双选会";
    const pastFair = "【4月30日18:00】春季招聘会";
    const recapFair = "【5月1日15:00】招聘会回顾";
    const impossibleFair = "【2月30日15:00】招聘会";
    const invalidTime = "【5月1日25:61】招聘会";
    const undatedFair = "【5月1日15:00】招聘会";
    const preview = "讲座预告｜如何理解量子力学？";
    const live = "直播预告｜今晚解读最新招生政策";
    const gaoxin = "高新校区春季读书活动第二期预告！";
    const sessionOnly = "高新专场｜物理讲座预告";
    const repeat = "科技讲座活动第二期预告";
    const twoVenues = "春季讲座活动预告";
    const pastLocation = "在东校区举办的第一期讲座受到广泛关注。";
    const calendar = "一周活动抢先知【5.01-5.07】";
    const submissions = "征集令｜东区摄影作品展";
    const opening = "大学医院劳务派遣岗位招聘启事";
    const internship = "就在5月2日，高新校区实习岗位供需对接会！";
    const invitationOnly = "实习岗位供需对接会";
    const previous = "就在4月30日，高新校区实习岗位供需对接会！";
    const trailer = "校园电影节活动预告片上线";
    const tips = "如何撰写一份招聘启事";
    const adviceOnly = "教你怎么写摄影大赛征集令";
    const fairReport = "5月1日学院举办实习岗位供需对接会";
    const roundup = "回顾｜东区摄影作品征集令";
    const unknownPreview = "精彩预告";
    const summary = "报告时间：2026年5月6日，报告地点：东校区学术厅";
    const day = "2026-05-01";
    const items = [
      [exam, "考试期间西校区增开校车，请考生按时到达考场。"],
      [award, "研究生专项奖学金评选工作现已启动。"],
      [call, "获得校级奖学金者优先。曾获校级荣誉者可申请奖学金。"],
      [report, "学校增开了校车，为考生提供出行保障。"],
      [
        credentials,
        "在校期间曾获得国家奖学金的学生可优先考虑。须填写上次获得的奖学金金额。",
      ],
      [hiring, "申请者需填写在校任职经历及奖学金获奖情况。"],
      [guide, ""],
      [recap, "会上介绍了校车安排。"],
      [advice, "合理安排早餐时间。"],
      [interview, ""],
      [abbreviated, "曾获院长奖学金的同学，此次不得重复申报。"],
      [summer, ""],
      [credits, ""],
      [countdown, ""],
      [feature, "他曾在大二年级担任班长。"],
      [invitation, "欢迎到东校区和高新校区参观。"],
      [ceremony, ""],
      [direct, ""],
      [jobFair, ""],
      [visit, "获得国家奖学金、优秀毕业生等奖学金及荣誉称号者优先。"],
      [received, "我校本科生在国际会议上展示了研究成果。"],
      [writing, ""],
      [review, ""],
      [submission, ""],
      [admission, "一、申请条件 二、申请材料", day],
      // A speaker biography may list research results in a genuine invitation.
      [
        paper,
        summary,
        day,
        "报告时间：2026-05-01\n报告地点：高新校区会议室\n报告人简介：讲授物理化学，研究成果发表在多家期刊。",
      ],
      [
        sharing,
        "学院拟举办就业分享会。活动时间\n5月16日14:00\n活动地点\n读者服务中心",
        day,
      ],
      [
        past,
        summary,
        "2026-04-30T16:00:00Z",
        "报告时间：4月30日 报告地点：学术厅",
      ],
      [recapTalk, "讲座时间：5月1日，讲座地点：图书馆", day],
      [missing, "报告时间：5月6日 联系地点：办公室", day],
      [unknown, summary, null],
      [invalid, "讲座时间：2月30日，讲座地点：东校区", "2026-02-01"],
      [placeholder, "报告时间：5月6日，报告地点：待定", day],
      [minutes, "会议时间：5月1日 会议地点：学术厅", day],
      [record, "活动时间：5月1日 活动地点：礼堂", day],
      [
        seminar,
        "Speaker：Li\nTime: 2026年5月3日 15:00\nRoom: 东区管理科研楼",
        day,
      ],
      [returning, "校友大会直播入口见下方。", day],
      [agenda, "Title: Staff meeting Time: 5月3日 14:00 Room: 1418", day],
      [late, "Speaker: Wu Time: 4月30日 15:00 Room: 1418", day],
      [recruiting, "薪酬福利：五险二金、员工公寓、餐厅、班车等", day],
      [session, "地点：西校区学术厅", day],
      [benefits, "公司提供员工宿舍、餐补、班车、带薪年假。"],
      [shuttle, "公司福利含员工宿舍和班车。学校为参会学生增开免费班车。"],
      [dorm, "福利：餐补、班车接送。校内学生宿舍可申请临时住宿。", day],
      [hiringAdvice, "", day],
      [commute, "地点：西校区，公司提供通勤车和职工宿舍。"],
      [lodging, "企业有员工班车。学校为外地参会学生提供住宿。", day],
      [pastFair, "", "2026-04-30T16:00:00Z"],
      [recapFair, "", day],
      [impossibleFair, "", "2026-02-01"],
      [invalidTime, "", day],
      [undatedFair, "", null],
      [preview, ""],
      [live, ""],
      [gaoxin, ""],
      [sessionOnly, ""],
      [repeat, "本次在高新园区。", day, pastLocation],
      [twoVenues, "", day, `${pastLocation}第二期仍在东区，另设高新校区会场。`],
      [calendar, ""],
      [submissions, ""],
      [opening, ""],
      [internship, "实习岗位对接会来啦！", day],
      [invitationOnly, "第三届实习岗位供需对接会即将开启！"],
      [previous, "实习岗位对接会来啦！", "2026-04-30T16:00:00Z"],
      [trailer, ""],
      [tips, ""],
      [adviceOnly, ""],
      [fairReport, "", day],
      [roundup, ""],
      [unknownPreview, ""],
    ].map(([title, summary, publishedAt = observedAt, bodyText], index) => ({
      sourceId,
      title,
      summary,
      bodyText,
      canonicalUrl: `https://${host}/${clientRunId}/${index}`,
      revisionHash: (index + 1).toString(16).padStart(64, "0"),
      observedAt,
      publishedAt,
      publicationType: "news",
    }));
    await expect(
      await request.post(batches, {
        headers,
        data: {
          protocolVersion: "1",
          producerVersion: "playwright",
          clientRunId,
          batchId: randomUUID(),
          observedAt,
          sources: [{ id: sourceId, name: "Campus", allowedHosts: [host] }],
          items,
        },
      }),
    ).toBeOK();
    for (const [filters, titles] of [
      [
        { type: "news" },
        [
          report,
          recap,
          advice,
          feature,
          received,
          writing,
          review,
          past,
          recapTalk,
          missing,
          unknown,
          invalid,
          placeholder,
          minutes,
          record,
          agenda,
          late,
          pastFair,
          recapFair,
          impossibleFair,
          invalidTime,
          undatedFair,
          hiringAdvice,
          previous,
          trailer,
          tips,
          adviceOnly,
          fairReport,
          roundup,
          unknownPreview,
        ],
      ],
      [
        { type: "notice" },
        [
          exam,
          award,
          call,
          credentials,
          hiring,
          guide,
          interview,
          abbreviated,
          summer,
          credits,
          countdown,
          invitation,
          ceremony,
          direct,
          jobFair,
          visit,
          submission,
          admission,
          paper,
          sharing,
          seminar,
          returning,
          recruiting,
          session,
          benefits,
          shuttle,
          dorm,
          commute,
          lodging,
          preview,
          live,
          gaoxin,
          sessionOnly,
          repeat,
          twoVenues,
          calendar,
          submissions,
          opening,
          internship,
          invitationOnly,
        ],
      ],
      [{ keyword: "本科生" }, [summer, credits, ceremony, received]],
      [{ keyword: "奖学金" }, [award, call, abbreviated]],
      [{ keyword: "国家奖学金" }, [credentials, visit]],
      [{ keyword: "校车" }, [exam, report, recap, shuttle]],
      [{ keyword: "住宿" }, [dorm, lodging]],
      [{ keyword: "通勤车和职工宿舍" }, [commute]],
      [{ keyword: "员工宿舍" }, [benefits, shuttle]],
      [{ keyword: "东校区", query: "讲座活动预告" }, [twoVenues]],
      [{ keyword: "东校区", query: "科技讲座" }, []],
      [
        { keyword: "高新校区", query: "讲座" },
        [sessionOnly, repeat, twoVenues],
      ],
      [{ keyword: "第一期讲座" }, [repeat, twoVenues]],
    ] as const) {
      const list = await request.get("/api/publications", {
        params: { source: sourceId, pageSize: 50, ...filters },
      });
      await expect(list).toBeOK();
      const actual = (await list.json()).data.map(
        (row: { revision: { title: string } }) => row.revision.title,
      );
      expect(actual.sort()).toEqual([...titles].sort());
    }
    const response = await request.get(inbox, { params: { pageSize: 100 } });
    await expect(response).toBeOK();
    const alerts = (await response.json()).data
      .filter((row: { kind: string }) => row.kind === "keyword_notice")
      .map((row: { title: string }) => row.title);
    expect(alerts.sort()).toEqual(
      [
        exam,
        award,
        call,
        abbreviated,
        summer,
        credits,
        countdown,
        invitation,
        ceremony,
        direct,
        jobFair,
        submission,
        shuttle,
        gaoxin,
        sessionOnly,
      ].sort(),
    );
  } finally {
    await db.query(
      `DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword=ANY($2::text[])`,
      [user.id, followed],
    );
    await db.query(
      `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)`,
      [sourceId],
    );
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [sourceId]);
    await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId"=$1', [
      clientRunId,
    ]);
    await db.end();
  }
});

test("keyword changes reject invalid phrases, stale viewers and concurrent overflows", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const prefix = randomUUID().slice(0, 8);
  await db.connect();
  try {
    const data = { keyword: prefix, subscribed: true };
    expect(
      (
        await request.put(keywords, {
          headers: { "x-life-expected-viewer": "someone-else" },
          data,
        })
      ).status(),
    ).toBe(409);
    for (const keyword of [" ", "水", "　%_", "a\u200b", "水".repeat(41)]) {
      expect(
        (await request.put(keywords, { data: { ...data, keyword } })).status(),
      ).toBe(400);
    }
    await db.query(
      `INSERT INTO "UserNoticeKeyword" ("userId",keyword)
      SELECT $1,$2::text||i FROM generate_series(1,19)i`,
      [user.id, prefix],
    );
    const writes = await Promise.all(
      ["a", "b"].map((suffix) =>
        request.put(keywords, { data: { ...data, keyword: prefix + suffix } }),
      ),
    );
    expect(writes.map((result) => result.status()).sort()).toEqual([200, 400]);
    await expect(
      await request.put(keywords, { data: { ...data, keyword: `${prefix}1` } }),
    ).toBeOK();
    expect((await (await request.get(keywords)).json()).keywords).toHaveLength(
      20,
    );
    await db.query("BEGIN; SET LOCAL ROLE life_ustc_runtime");
    await db.query(`SELECT set_config('app.user_id','other-viewer',true)`);
    expect(
      (
        await db.query(
          `SELECT keyword FROM "UserNoticeKeyword" WHERE "userId"=$1`,
          [user.id],
        )
      ).rowCount,
    ).toBe(0);
    await expect(
      db.query(
        `INSERT INTO "UserNoticeRead" ("userId","groupKey") VALUES ($1,'wrong-viewer')`,
        [user.id],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      `DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND starts_with(keyword,$2)`,
      [user.id, prefix],
    );
    await db.end();
  }
});
