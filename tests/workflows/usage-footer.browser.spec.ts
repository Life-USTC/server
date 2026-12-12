import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("public pages and usage guides offer the same ordered footer links", async ({
  page,
  request,
}) => {
  const entry = await request.get("/usage?from=footer", { maxRedirects: 0 });
  const alternate = await request.head("/usage/?from=footer", {
    maxRedirects: 0,
  });
  for (const response of [entry, alternate]) {
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe("/usage/mobile?from=footer");
  }

  const links = [
    { name: "使用教程", href: "/usage" },
    { name: "GitHub", href: "https://github.com/Life-USTC/server" },
    { name: "服务条款", href: "/terms" },
    { name: "隐私政策", href: "/privacy" },
  ];
  const footer = page
    .getByRole("contentinfo")
    .getByRole("navigation", { name: "页脚导航" });

  for (const path of [
    "/",
    "/terms",
    "/usage/mobile",
    "/usage/mcp",
    "/usage/cli",
    "/usage/bot",
  ]) {
    expect((await page.goto(path))?.ok()).toBe(true);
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
