import { expect, test } from "@playwright/test";

test("Google Analytics stays disabled with no approved stream configured", async ({
  page,
}) => {
  for (const path of [
    "/?code=private",
    "/search?q=private",
    "/oauth/device?code=private",
  ]) {
    await page.goto(path);
    await expect(
      page.locator('script[src*="googletagmanager.com"]'),
    ).toHaveCount(0);
    expect(await page.evaluate(() => "dataLayer" in window)).toBe(false);
  }
});
