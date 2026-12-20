import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("leaving the app reports one foreground duration without the address or session", async ({
  page,
  isMobile,
  baseURL,
}) => {
  await page
    .context()
    .addCookies([{ name: "test-visit", value: "private", url: baseURL ?? "" }]);
  const visits: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/_internal/visit")) visits.push(req.url());
  });
  const privacy = page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("link", { name: "隐私政策", exact: true });
  await page.goto("/?code=private");
  if (isMobile) await page.locator("[data-topbar-menu]").tap();
  await privacy.click();
  await expect(page).toHaveURL(/\/privacy$/);
  expect(visits).toHaveLength(0);

  await page.goto("/search?q=private");
  if (isMobile) await page.locator("[data-topbar-menu]").tap();
  const reported = page.waitForResponse("**/_internal/visit");
  await privacy.click();
  const response = await reported;
  expect(response.status()).toBe(204);
  const req = response.request();
  expect(req.postData()).toBeNull();
  const headers = await req.allHeaders();
  expect(headers["x-life-visit-seconds"]).toMatch(/^[1-9]\d*$/);
  expect(headers.cookie).toBeUndefined();
  expect(headers.referer).toBeUndefined();
  await expect(page).toHaveURL(/\/privacy$/);
  expect(visits).toEqual([new URL("/_internal/visit", baseURL).href]);
});
