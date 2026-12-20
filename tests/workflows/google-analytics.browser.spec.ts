import { expect, test } from "@playwright/test";

const configured = process.env.PLAYWRIGHT_GA === "1";
const frame = 'iframe[src="/_internal/web-analytics"]';

test.use({ locale: "en-US" });

test("private routes and authorization callbacks never start Google Analytics", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("https://www.googletagmanager.com/**", (route) =>
    route.abort(),
  );
  page.on("request", (request) => {
    if (
      /googletagmanager\.com|google-analytics\.com|\/_internal\/web-analytics/.test(
        request.url(),
      )
    )
      requests.push(request.url());
  });
  if (configured) {
    await page.goto("/privacy");
    await page.getByRole("button", { name: "Allow analytics" }).click();
  }
  for (const path of [
    "/?code=private",
    "/search?state=private",
    "/search?list=saved",
    "/oauth/device?code=private",
    ...(configured ? [] : ["/", "/search?q=private"]),
  ]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).not.toContain(
      "googletagmanager.com",
    );
    await expect(page.locator(frame)).toHaveCount(0);
    await expect(
      page.locator('script[src*="googletagmanager.com"]'),
    ).toHaveCount(0);
    expect(await page.evaluate(() => "dataLayer" in window)).toBe(false);
  }
  expect(requests).toEqual([]);
  expect(
    (await page.context().cookies()).some((cookie) =>
      cookie.name.startsWith("_ga"),
    ),
  ).toBe(false);
});

if (configured) {
  test("visitors can decline, opt in on the policy page and withdraw across tabs", async ({
    page,
    context,
    baseURL,
  }) => {
    const scripts: string[] = [];
    await context.route("https://www.googletagmanager.com/**", (route) => {
      scripts.push(route.request().url());
      return route.abort();
    });
    await page.goto("/search?q=private-search");
    const decline = page.getByRole("button", { name: "Decline" });
    await decline.press("Space");
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Search" })).toHaveValue(
      "private-search",
    );
    await expect(decline).toHaveCount(0);
    await expect(page.locator(frame)).toHaveCount(0);
    expect(scripts).toEqual([]);

    const policy = await context.newPage();
    await policy.goto("/privacy");
    await expect(policy.getByText(/Google Analytics is off/)).toBeVisible();
    await policy
      .getByRole("button", { name: "Allow analytics" })
      .press("Enter");
    await expect(page.locator(frame)).toHaveCount(1);
    await expect
      .poll(() => scripts)
      .toEqual(["https://www.googletagmanager.com/gtag/js?id=G-LIFETEST"]);
    const analytics = page.frame({ url: `${baseURL}/_internal/web-analytics` });
    expect(await analytics?.evaluate(() => document.referrer)).toBe("");
    expect(
      await analytics?.evaluate(
        () =>
          innerHeight > 0 &&
          innerHeight < document.documentElement.scrollHeight * 0.9,
      ),
    ).toBe(true);
    const commands = await analytics?.evaluate(() =>
      window.dataLayer?.map((args) => Array.from(args)),
    );
    expect(JSON.stringify(commands)).not.toContain("private-search");
    expect(commands?.filter(([name]) => name === "event")).toEqual([
      [
        "event",
        "page_view",
        expect.objectContaining({
          page_location: `${baseURL}/search`,
          page_title: "Search",
        }),
      ],
      [
        "event",
        "view_search_results",
        expect.objectContaining({ page_location: `${baseURL}/search` }),
      ],
    ]);
    await expect(policy.locator(frame)).toHaveCount(0);
    await policy.getByRole("button", { name: "Withdraw consent" }).click();
    await expect(page.locator(frame)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Search" })).toHaveValue(
      "private-search",
    );
    await expect(page.locator(frame)).toHaveCount(0);
    expect(scripts).toHaveLength(1);
  });
}

for (const { locale, excluded, withdrawal, link } of [
  {
    locale: "zh-CN",
    excluded: "不向 Google 发送搜索词、表单内容",
    withdrawal: "撤回后",
    link: "隐私政策",
  },
  {
    locale: "en-US",
    excluded: "We exclude search terms, form contents",
    withdrawal: "Withdrawing stops reporting",
    link: "Privacy Policy",
  },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("terms link to optional analytics disclosures and withdrawal controls", async ({
      page,
    }) => {
      await page.goto("/terms");
      const policy = page.getByRole("article");
      await expect(policy).toContainText("Google Analytics");
      await policy.getByRole("link", { name: link, exact: true }).click();
      await expect(page).toHaveURL(/\/privacy$/);
      await expect(policy).toContainText(excluded);
      await expect(policy).toContainText(withdrawal);
      await expect(policy).toContainText("Cloudflare Analytics Engine");
      await expect(page.locator(frame)).toHaveCount(0);
    });
  });
}
