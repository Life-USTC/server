import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("section introduction keeps its context readable beside or below the course", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 320 : 1180, height: 900 });
  await page.goto("/catalog/sections/9902001");

  const agenda = page.getByRole("heading", { name: "未来七天的上课安排" });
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
  await expect(agenda.locator("..")).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("region", { name: "考试安排" })).toHaveCount(0);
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

test("published exam information precedes the weekly class schedule", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902003");
  const exams = page.getByRole("region", { name: "考试安排" });
  await expect(exams.getByRole("heading", { name: "日期待定" })).toBeVisible();
  const examLink = page.getByRole("link", { name: /考试 · 闭卷/ });
  await expect(examLink).toHaveAttribute(
    "href",
    "/catalog/sections/9902003/schedule#exam-3",
  );
  await expect(examLink).toHaveCount(1);
  const examHeading = await exams
    .getByRole("heading", { name: "考试安排" })
    .boundingBox();
  const classes = await page
    .getByRole("heading", { name: "未来七天的上课安排" })
    .boundingBox();
  expect(examHeading?.y ?? Infinity).toBeLessThan(classes?.y ?? 0);
});
