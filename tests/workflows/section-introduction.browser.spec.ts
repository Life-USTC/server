import { expect, test } from "@playwright/test";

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
  await expect(page.getByRole("link", { name: "课程档案" })).toHaveCount(0);
  await expect(
    context.getByRole("link", { name: /^2025年秋季学期/ }),
  ).toHaveAttribute("href", "/catalog/sections/9902005");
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
