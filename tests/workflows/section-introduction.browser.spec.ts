import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("section introduction keeps its context readable beside or below the course", async ({
  page,
}, testInfo) => {
  const mobile = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 320 : 1180, height: 900 });
  await page.goto("/catalog/sections/9902001");

  const courseArchive = page.getByRole("link", { name: "课程档案" });
  const context = page.getByRole("complementary", { name: "班级信息" });
  const contextIsAlongside = async () => {
    const [course, details] = await Promise.all([
      courseArchive.boundingBox(),
      context.boundingBox(),
    ]);
    return Boolean(
      course && details && details.x > course.x && details.y < course.y,
    );
  };

  await expect(courseArchive).toBeVisible();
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
    const comments = await page.locator("#comments").boundingBox();
    expect(comments?.width ?? 0).toBeGreaterThanOrEqual(640);
  }

  await context.getByText("更多班级信息", { exact: true }).click();
  await expect(context.getByText("总学时", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
