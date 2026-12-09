import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("section introduction keeps its context readable beside or below the course", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 320 : 1180, height: 900 });
  await page.goto("/catalog/sections/9902001");

  const agenda = page.getByRole("heading", { name: "上课安排" });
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
      .getByRole("button", { name: "订阅", exact: true })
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

test("section exams precede homework and schedule and support both views", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902003");
  const exams = page.getByRole("region", { name: "考试安排" });
  const homeworks = page.getByRole("heading", { name: "班级作业" });
  const schedule = page.getByRole("heading", { name: "上课安排" });
  await expect(exams.getByText(/日期待定/)).toBeVisible();
  await expect(
    exams.locator('[data-agenda-view="timeline"] #exam-3'),
  ).toBeVisible();
  await expect(exams.getByText(/人数/)).toHaveCount(0);
  const cards = exams.getByRole("button", { name: "卡片" });
  await expect(cards).toHaveAttribute("aria-pressed", "true");
  await exams.getByRole("button", { name: "表格" }).click();
  await expect(exams.getByRole("table")).toBeVisible();
  await expect(exams.locator("#exam-3")).toBeVisible();
  await cards.click();
  await expect(exams.getByRole("table")).toHaveCount(0);
  const exam = await exams.boundingBox();
  const homework = await homeworks.boundingBox();
  const classes = await schedule.boundingBox();
  expect(exam?.y ?? Infinity).toBeLessThan(homework?.y ?? 0);
  expect(homework?.y ?? Infinity).toBeLessThan(classes?.y ?? 0);

  await page.goto("/catalog/sections/9902003/schedule#exam-3");
  await expect(page).toHaveURL(/\/catalog\/sections\/9902003#exam-3$/);
  await expect(exams.locator("#exam-3")).toBeVisible();
});
