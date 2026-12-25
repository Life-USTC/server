import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

for (const locale of ["zh-cn", "en-us"]) {
  test(`public search and sharing metadata is rendered on the server in ${locale}`, async ({
    page,
    baseURL,
  }) => {
    if (!baseURL) throw new Error("Missing base URL");
    await page
      .context()
      .addCookies([{ name: "NEXT_LOCALE", value: locale, url: baseURL }]);
    const descriptions = new Set<string>();
    for (const [path, term] of [
      [
        "/",
        locale === "zh-cn"
          ? "中国科学技术大学"
          : "University of Science and Technology of China",
      ],
      ["/catalog/courses", locale === "zh-cn" ? "课程查询" : "course catalog"],
      ["/usage/mcp", "MCP"],
      [
        "/catalog/young-events",
        locale === "zh-cn" ? "第二课堂活动" : "second classroom activities",
      ],
    ]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      const title = await page.title();
      expect(title).toContain(term);
      expect(title).toContain("Life@USTC");
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        "content",
        title,
      );
      const description = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(description).toBeTruthy();
      descriptions.add(description ?? "");
      await expect(
        page.locator('meta[name="twitter:description"]'),
      ).toHaveAttribute("content", description ?? "");
      if (path === "/") {
        const json = await page
          .locator('head script[type="application/ld+json"]')
          .textContent();
        expect(JSON.parse(json ?? "")).toMatchObject({
          "@type": "WebSite",
          name: "Life@USTC",
          url: await page.locator('link[rel="canonical"]').getAttribute("href"),
        });
      }
    }
    expect(descriptions.size).toBe(4);
  });
}
