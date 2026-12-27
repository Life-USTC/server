import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("readers can open a shuttle notice by keyboard and choose a topic from a search question", async ({
  page,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const clientRunId = randomUUID();
  const sourceId = `question-${clientRunId}`;
  const host = "search-reader.example";
  const observedAt = new Date().toISOString();
  const shuttle = "关于调整高新园区班车运行安排的通知";
  const award = "关于开展本科生国家奖学金评选工作的通知";
  const phrase = "奖学金获奖情况";
  const question = "本科生有哪些奖学金可以申请";
  const timetable = "高新校区的校车时刻表在哪里看？";
  const name = "校园服务中心";
  await db.connect();
  try {
    await expect(
      await page.request.post("/api/ingestion/publications/batches", {
        headers: {
          "X-Publication-Ingestion-Secret": "local-publication-workflow",
        },
        data: {
          protocolVersion: "1",
          producerVersion: "playwright",
          clientRunId,
          batchId: randomUUID(),
          observedAt,
          sources: [{ id: sourceId, name, allowedHosts: [host] }],
          items: [shuttle, award].map((title, index) => ({
            title,
            bodyText: title === award ? `请填写${phrase}。` : undefined,
            sourceId,
            observedAt,
            publishedAt: observedAt,
            publicationType: "notice",
            canonicalUrl: `https://${host}/${clientRunId}/${index}`,
            revisionHash: String(index + 1).repeat(64),
          })),
        },
      }),
    ).toBeOK();
    const main = page.getByRole("main");
    const awardLink = main.getByRole("link", { name: award, exact: true });
    const search = new URLSearchParams({ query: phrase, source: sourceId });
    await page.goto(`/notices?${search}`);
    await expect(main.getByText("没有匹配的内容")).toBeVisible();
    const preview = main.getByRole("link", {
      name: `查看「${phrase}」的往期通知`,
    });
    await expect(preview).toBeVisible();
    const query = main.getByRole("searchbox", { name: "搜索" });
    await query.fill("校车");
    await expect(preview).toHaveCount(0);
    await query.fill(phrase);
    await preview.press("Enter");
    const history = new URLSearchParams({
      keyword: phrase,
      fold: "1",
    });
    await expect(page).toHaveURL(`/notices?${history}`);
    await expect(awardLink).toBeVisible();
    await expect(preview).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(`/notices?${search}`);
    await expect(query).toHaveValue(phrase);

    await page.goto("/notices?query=教学楼在哪里？");
    await expect(main.getByRole("link", { name: /的往期通知/ })).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: "订阅关键词" }),
    ).toHaveAttribute("href", "/workspace/notice-keywords");
    await page.goto("/notices?query=明天高新校区的校车几点发车？");
    await expect(
      main.getByRole("link", { name: "查看「校车」的往期通知" }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: shuttle, exact: true }),
    ).toHaveCount(0);

    await page.goto("/catalog/courses");
    await page.getByRole("button", { name: "打开搜索", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "高新校区班车" }).click();
    const input = dialog.getByRole("combobox");
    await expect(input).toHaveValue("高新校区班车");
    const bus = dialog
      .getByRole("group", { name: "新闻与公告", exact: true })
      .getByRole("option");
    await expect(bus).toContainText(shuttle);
    await expect(bus).toContainText(name);
    await input.fill("明天高新校区的校车几点发车？");
    await expect(
      dialog.getByText("未找到相关结果", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("link", { name: "查看校车时刻表" }),
    ).toHaveAttribute("href", "/catalog/bus");
    await input.fill("上周东校区的校车时间");
    await expect(
      dialog.getByText("未找到相关结果", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("link", { name: "查看校车时刻表" }),
    ).toHaveAttribute("href", "/catalog/bus");
    await expect(
      dialog.getByRole("link", { name: "浏览公告" }),
    ).toHaveAttribute("href", /\/notices\?query=.+&fold=1/);
    await input.fill(timetable);
    await expect(bus).toContainText(shuttle);
    await expect(
      dialog.getByRole("link", { name: "查看校车时刻表" }),
    ).toHaveAttribute("href", "/catalog/bus");
    await input.press("ArrowDown");
    await expect(bus).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(main.getByRole("heading", { name: shuttle })).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname.startsWith("/notices/"));
    const from = new URL(page.url()).searchParams.get("from");
    expect(from).toBe(
      `/notices?${new URLSearchParams({ query: timetable, fold: "1" })}`,
    );

    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: "zh-cn" },
      }),
    ).toBeOK();
    await page.goto(`/search?q=${encodeURIComponent(question)}`);
    const result = main
      .getByRole("group", { name: "新闻与公告", exact: true })
      .getByRole("option");
    await expect(result).toContainText(award);
    await expect(result).toContainText("公告 · ");
    await main.getByRole("link", { name: "浏览公告" }).click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/notices" &&
        url.searchParams.get("query") === question &&
        url.searchParams.get("fold") === "1",
    );
    await expect(
      main.getByText(/按以下条件搜索.*本科生.*奖学金.*优先显示申请/),
    ).toBeVisible();
    await expect(awardLink).toBeVisible();
    await expect(
      main.getByRole("link", { name: "查看「奖学金」的往期通知" }),
    ).toBeVisible();
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(main.getByRole("textbox", { name: "通知关键词" })).toHaveValue(
      "奖学金",
    );
    const named = "有没有面向本科生的国家奖学金申请通知";
    await page.goto(
      `/notices?${new URLSearchParams({ query: named, fold: "1" })}`,
    );
    await expect(awardLink).toBeVisible();
    await main
      .getByRole("link", { name: "查看「国家奖学金」的往期通知" })
      .click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("keyword") === "国家奖学金",
    );
    await expect(awardLink).toBeVisible();
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(main.getByRole("textbox", { name: "通知关键词" })).toHaveValue(
      "国家奖学金",
    );
    const event = "高新校区的科技活动周邀请函";
    await page.goto(`/search?q=${encodeURIComponent(event)}`);
    await main.getByRole("link", { name: "浏览公告" }).click();
    await expect(
      main.getByText(/按以下条件搜索.*高新校区.*科技活动周.*邀请函/),
    ).toBeVisible();
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(main.getByRole("textbox", { name: "通知关键词" })).toHaveValue(
      "科技活动周",
    );
    await page.goto(`/search?q=${encodeURIComponent("东校区的讲座预告")}`);
    await main.getByRole("link", { name: "浏览公告" }).click();
    await expect(
      main.getByText(/按以下条件搜索.*东校区.*讲座.*预告/),
    ).toBeVisible();
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(main.getByRole("textbox", { name: "通知关键词" })).toHaveValue(
      "讲座",
    );
    const keywords = await page.request.get("/api/workspace/notice-keywords");
    await expect(keywords).toBeOK();
    expect(await keywords.json()).toEqual({ keywords: [] });

    await page.getByRole("button", { name: "打开搜索", exact: true }).click();
    await input.fill("最近高新校区的班车怎么安排");
    await dialog.getByRole("link", { name: "浏览公告" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      main.getByText(/按以下条件搜索.*近 30 天.*高新校区.*校车/),
    ).toBeVisible();
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 680 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      expect(
        await main.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await main.getByRole("link", { name: "订阅关键词" }).click();
    await expect(main.getByRole("textbox", { name: "通知关键词" })).toHaveValue(
      "校车",
    );
  } finally {
    await db.query(
      'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)',
      [sourceId],
    );
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [sourceId]);
    await db.query('DELETE FROM "IngestionRun" WHERE "clientRunId"=$1', [
      clientRunId,
    ]);
    await db.end();
  }
});
