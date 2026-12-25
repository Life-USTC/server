import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("public pages and usage guides pin the same help and policy links inside the sidebar", async ({
  page,
  isMobile,
}) => {
  const links = [
    { name: "使用教程", href: "/usage/mobile" },
    { name: "GitHub", href: "https://github.com/Life-USTC/server" },
    { name: "服务条款", href: "/terms" },
    { name: "隐私政策", href: "/privacy" },
  ];
  const footer = page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("navigation", { name: "帮助与政策" });
  const openDrawer = async () => {
    if (isMobile) await page.locator("[data-topbar-menu]").tap();
  };

  for (const path of [
    "/",
    "/terms",
    "/privacy",
    "/catalog/courses",
    "/usage/mobile",
    "/usage/mcp",
    "/usage/cli",
    "/usage/bot",
  ]) {
    expect((await page.goto(path))?.ok()).toBe(true);
    await openDrawer();
    await expect(
      page.getByRole("main").getByRole("navigation", { name: "帮助与政策" }),
    ).toHaveCount(0);
    await expect(footer).toBeInViewport({ ratio: 1 });
    await expect(footer.getByRole("link")).toHaveText(
      links.map(({ name }) => name),
    );
    for (const { name, href } of links) {
      await expect(
        footer.getByRole("link", { name, exact: true }),
      ).toHaveAttribute("href", href);
    }
  }

  await footer.getByRole("link", { name: "使用教程" }).click();
  await expect(page).toHaveURL(/\/usage\/mobile$/);
});

test("homepage links to the QQ bot guide and remembers dismissal", async ({
  page,
}) => {
  await page.goto("/");
  const notice = page.getByRole("link", {
    name: "试试 QQ 机器人 Presto 查看用法",
  });
  await expect(notice).toHaveAttribute("href", "/usage/bot");
  await notice.click();
  await expect(page).toHaveURL(/\/usage\/bot$/);
  await expect(
    page.getByRole("heading", { name: "认识 Presto" }),
  ).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "关闭 QQ 机器人提示" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-home-panel=schedule]")).toBeVisible();
  await expect(notice).toHaveCount(0);
});
