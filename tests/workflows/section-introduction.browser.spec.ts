import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("section introduction keeps its context readable beside or below the course", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 320 : 1180, height: 900 });
  await page.goto("/catalog/sections/9902001");

  const agenda = page.getByRole("heading", { name: "课程安排" });
  const context = page.getByRole("complementary", { name: "班级信息" });
  const contextIsAlongside = async () => {
    const [course, details] = await Promise.all([
      agenda.boundingBox(),
      context.boundingBox(),
    ]);
    return Boolean(
      course && details && details.x > course.x && details.y <= course.y,
    );
  };

  await expect(agenda).toBeVisible();
  await expect(
    context.getByRole("heading", { name: "简介", exact: true }),
  ).toBeVisible();
  await expect(
    context.getByRole("heading", { name: "班级信息", level: 2 }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "课程档案" })).toHaveCount(0);
  await expect(
    context.getByRole("link", { name: /^2025年秋季学期/ }),
  ).toHaveAttribute("href", "/catalog/sections/9902005");
  await expect(
    context
      .getByRole("heading", { name: "其他班级" })
      .or(context.getByText("更多班级信息", { exact: true })),
  ).toHaveText(["其他班级", "更多班级信息"]);
  await expect.poll(contextIsAlongside).toBe(false);

  if (!mobile) {
    await page
      .locator('[data-shell-navigation="desktop"]')
      .getByRole("button", { name: "切换侧边栏" })
      .click();
    await expect.poll(contextIsAlongside).toBe(true);
    const subscribe = await page
      .getByRole("button", { name: "收藏班级", exact: true })
      .boundingBox();
    expect(subscribe?.x ?? 0).toBeGreaterThan(900);
    const secondary = await context.boundingBox();
    expect(secondary?.width ?? 0).toBeGreaterThanOrEqual(280);
  }

  await context.getByText("更多班级信息", { exact: true }).click();
  await expect(context.getByText("总学时", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("section facts opened before hydration stay open only for this section", async ({
  page,
  isMobile,
}) => {
  // A short laptop uses an inner scroll pane, with the facts below the agenda.
  if (!isMobile) await page.setViewportSize({ width: 1100, height: 720 });
  const startup = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/entry/start.*.js", async (route) => {
    await startup.promise;
    await route.continue();
  });
  const more = page.getByText("更多班级信息", { exact: true });
  const hours = page.getByText("总学时", { exact: true });
  const position = () =>
    more.evaluate((el) => {
      const { top, x, width } = el.getBoundingClientRect();
      return { top, x, width };
    });
  let openedAt: Awaited<ReturnType<typeof position>>;
  try {
    await page.goto("/catalog/sections/9902001", { waitUntil: "commit" });
    await expect(more).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(hours).toBeVisible();
    openedAt = await position();
    expect(openedAt.width).toBeGreaterThan(0);
  } finally {
    startup.resolve();
  }

  await expect(page.locator("[data-detail-scroll-container]")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(hours).toBeVisible();
  await expect(more).toBeInViewport();
  const current = await position();
  expect(Math.abs(current.top - openedAt.top)).toBeLessThanOrEqual(1);
  expect(current.x).toBe(openedAt.x);
  expect(current.width).toBe(openedAt.width);
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(hours).toBeHidden();
  await more.click();
  await expect(hours).toBeVisible();

  await page
    .getByRole("complementary", { name: "班级信息" })
    .getByRole("link", { name: /^2025年秋季学期/ })
    .click();
  await expect(page).toHaveURL(/\/catalog\/sections\/9902005$/);
  await expect(more).toBeVisible();
  await expect(hours).toBeHidden();
});

test("late homework respects a reader who scrolled away from the facts", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1100, height: 600 });
  const viewer = "**/_internal/catalog/sections/9902001/viewer";
  const pending = page.waitForRequest(viewer);
  const personal = Promise.withResolvers<void>();
  await page.route(viewer, async (route) => {
    await personal.promise;
    await route.continue();
  });
  const detail = page.locator("[data-detail-scroll-container]");
  const pane = isMobile
    ? page.locator("[data-shell-scroll-container]")
    : detail;
  const more = page.getByText("更多班级信息", { exact: true });
  try {
    await page.goto("/catalog/sections/9902001");
    await pending;
    await more.click();
    await expect(page.locator("#overview[open]")).toBeVisible();
    await pane.evaluate((el) => el.scrollTo(0, 0));
    await expect(more).not.toBeInViewport();
  } finally {
    personal.resolve();
  }
  await expect(detail).toHaveAttribute("aria-busy", "false");
  await expect(pane).toHaveJSProperty("scrollTop", 0);
  await expect(more).not.toBeInViewport();
  await expect(page.locator("#overview[open]")).toBeVisible();
});

test("section materials show the textbook ISBN and reference under the introduction", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const jwId = randomInt(60_000_000, 70_000_000);
  const introduction = "课程包含密码协议实验。";
  const textbook = "应用密码学，示例编写组";
  const reference = "密码协议实验手册";
  await db.connect();
  try {
    const {
      rows: [section],
    } = await db.query<{ id: number }>(
      `INSERT INTO "Section" ("jwId", code, "courseId", "semesterId", "officialProfile")
       SELECT $1, $2, "courseId", "semesterId", $3::jsonb FROM "Section" WHERE "jwId" = 9902001
       RETURNING id`,
      [
        jwId,
        `MATERIALS.${jwId}`,
        JSON.stringify({
          desc: { cn: introduction },
          textbook,
          textbooks: [
            {
              nameZh: "应用密码学",
              author: "示例编写组",
              isbn: "9787300000001",
            },
          ],
          ref: reference,
        }),
      ],
    );
    expect(section).toBeDefined();
    try {
      await page.goto(`/catalog/sections/${jwId}`);
      const context = page.getByRole("complementary", { name: "班级信息" });
      await expect(
        context.getByText(introduction, { exact: true }),
      ).toBeVisible();
      const materials = context
        .locator("dl")
        .filter({ has: page.getByText("教材", { exact: true }) });
      await expect(materials.locator("dt")).toHaveText(["教材", "参考书"]);
      await expect(materials.locator("dd")).toHaveText([
        `${textbook}（ISBN：9787300000001）`,
        reference,
      ]);
    } finally {
      await db.query('DELETE FROM "Section" WHERE id = $1', [section.id]);
    }
  } finally {
    await db.end();
  }
});

test("section switches from the timeline to all tables and preserves exam links", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902003");
  const exams = page.locator("#exams");
  const homeworks = page.getByRole("heading", { name: "班级作业" });
  const schedule = page.getByRole("heading", { name: "上课安排" });
  const agenda = page.getByRole("region", { name: "课程安排" });
  const report = agenda.getByRole("button", {
    name: "实验报告与误差分析",
    exact: true,
  });
  await expect(agenda.getByRole("heading", { name: "日期待定" })).toBeVisible();
  await expect(agenda.locator('[data-agenda-view="timeline"]')).toHaveText([
    /作业｜实验报告与误差分析/,
    /考试｜期中考试/,
  ]);
  await expect(report).toBeVisible();
  await expect(
    agenda.getByText("考试｜期中考试", { exact: true }),
  ).toBeVisible();
  await expect(agenda.getByText(/人数/)).toHaveCount(0);
  await agenda.getByRole("link", { name: "全部表格" }).click();
  await expect(exams.getByRole("table")).toBeVisible();
  await expect(exams.locator("#exam-3")).toBeVisible();
  const exam = await exams.boundingBox();
  const homework = await homeworks.boundingBox();
  const classes = await schedule.boundingBox();
  expect(exam?.y ?? Infinity).toBeLessThan(homework?.y ?? 0);
  expect(homework?.y ?? Infinity).toBeLessThan(classes?.y ?? 0);
  await agenda.getByRole("link", { name: "时间线" }).click();
  await expect(exams.getByRole("table")).toHaveCount(0);
  await expect(report).toBeVisible();

  await page.goto("/catalog/sections/9902003/schedule#exam-3");
  await expect(page).toHaveURL(/\/catalog\/sections\/9902003#exam-3$/);
  await expect(exams.locator("#exam-3")).toBeVisible();
});
