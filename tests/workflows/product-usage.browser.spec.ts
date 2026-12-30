import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("the shell marks a foreground page and its automatic refresh separately", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { value: false });
  });
  await page.clock.install();
  const shellReads: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/_internal/shell-bootstrap"))
      shellReads.push(request.headers()["x-life-activity"]);
  });
  const bootstrapped = page.waitForResponse("**/_internal/shell-bootstrap");
  await page.goto("/catalog/courses");
  expect((await bootstrapped).request().headers()["x-life-activity"]).toBe(
    "interactive",
  );
  await expect(page.locator("[data-shell-sign-in]")).toBeVisible();

  async function setVisibility(value: DocumentVisibilityState) {
    await page.evaluate((visibility) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: visibility,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  }

  await setVisibility("hidden");
  await page.clock.fastForward(31_000);
  expect(shellReads).toEqual(["interactive"]);

  const refreshed = page.waitForResponse("**/_internal/shell-bootstrap");
  await setVisibility("visible");
  expect((await refreshed).request().headers()["x-life-activity"]).toBe(
    "background",
  );
});

test("browser automation marks same-origin requests as development", async ({
  page,
}) => {
  const bootstrapped = page.waitForResponse("**/_internal/shell-bootstrap");
  await page.goto("/catalog/courses");
  expect(await page.evaluate(() => navigator.webdriver)).toBe(true);
  expect((await bootstrapped).request().headers()["x-life-activity"]).toBe(
    "development",
  );

  const visit = page.waitForRequest("**/_internal/visit");
  await page.evaluate(async () => {
    await fetch("/_internal/visit", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "x-life-visit-seconds": "1" },
    });
  });
  expect((await visit).headers()["x-life-activity"]).toBeUndefined();
});

test("an anonymous visit reports one duration without the address or session", async ({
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
  await expect(page.locator("[data-shell-sign-in]")).toBeVisible();
  if (isMobile) await page.locator("[data-topbar-menu]").tap();
  const reported = page.waitForResponse("**/_internal/visit");
  await privacy.click();
  const response = await reported;
  expect(response.status()).toBe(204);
  const req = response.request();
  expect(req.postData()).toBeNull();
  const headers = await req.allHeaders();
  expect(headers["x-life-visit-audience"]).toBe("anonymous");
  expect(headers["x-life-visit-seconds"]).toMatch(/^[1-9]\d*$/);
  expect(headers.cookie).toBeUndefined();
  expect(headers.referer).toBeUndefined();
  await expect(page).toHaveURL(/\/privacy$/);
  expect(visits).toEqual([new URL("/_internal/visit", baseURL).href]);
});

test("a signed-in visit spans public pages and never transmits its session", async ({
  page,
  isMobile,
}) => {
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
  });
  await expect(login).toBeOK();
  const visits: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/_internal/visit")) visits.push(request.url());
  });
  const profile = page.getByRole("button", { name: "个人菜单" });
  await page.goto("/catalog/courses");
  await expect(profile).toBeVisible();
  if (isMobile) await page.locator("[data-topbar-menu]").tap();
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  const ready = page.waitForResponse("**/_internal/shell-bootstrap");
  await sidebar.getByRole("link", { name: "首页", exact: true }).click();
  await expect(page).toHaveURL("/");
  await ready;
  await expect(profile).toBeVisible();
  expect(visits).toHaveLength(0);

  if (isMobile) await page.locator("[data-topbar-menu]").tap();
  const reported = page.waitForResponse("**/_internal/visit");
  await sidebar.getByRole("link", { name: "隐私政策", exact: true }).click();
  const response = await reported;
  expect(response.status()).toBe(204);
  const request = response.request();
  const headers = await request.allHeaders();
  expect(headers["x-life-visit-audience"]).toBe("authenticated");
  expect(headers["x-life-visit-seconds"]).toMatch(/^[1-9]\d*$/);
  expect(headers.cookie).toBeUndefined();
  expect(headers.authorization).toBeUndefined();
  expect(headers.referer).toBeUndefined();
  expect(request.postData()).toBeNull();
  await expect(page).toHaveURL(/\/privacy$/);
  expect(visits).toHaveLength(1);
});

for (const protection of ["doNotTrack", "globalPrivacyControl"]) {
  test(`${protection} suppresses the entire foreground report`, async ({
    page,
    isMobile,
  }) => {
    await page.addInitScript((name) => {
      Object.defineProperty(navigator, name, {
        value: name === "doNotTrack" ? "1" : true,
      });
    }, protection);
    const visits: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/_internal/visit"))
        visits.push(request.url());
    });
    await page.goto("/search");
    await expect(page.locator("[data-shell-sign-in]")).toBeVisible();
    if (isMobile) await page.locator("[data-topbar-menu]").tap();
    await page
      .locator('[data-sidebar="sidebar"]')
      .getByRole("link", { name: "隐私政策", exact: true })
      .click();
    await expect(page).toHaveURL(/\/privacy$/);
    expect(visits).toHaveLength(0);
  });
}
