import { expect, type Page, test } from "@playwright/test";

const configured = process.env.PLAYWRIGHT_GA === "1";
const frame = 'iframe[src="/_internal/web-analytics"]';
const preference = "life-ustc:google-analytics:v1";

async function events(page: Page, name: string) {
  return page
    .locator(frame)
    .evaluate(
      (el: HTMLIFrameElement, eventName) =>
        el.contentWindow?.dataLayer
          ?.filter((args) => args[0] === "event" && args[1] === eventName)
          .map((args) => args[2]) ?? [],
      name,
    );
}

async function enable(page: Page, path: string) {
  await page.route("https://www.googletagmanager.com/**", (route) =>
    route.abort(),
  );
  await page.goto(path);
  await page.getByRole("button", { name: "Allow analytics" }).click();
  await expect.poll(() => events(page, "page_view")).toHaveLength(1);
}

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
  test("the analytics prompt links to settings without opting in", async ({
    page,
  }) => {
    await page.goto("/search");
    const prompt = page.getByRole("region", { name: "Detailed analytics" });
    await expect(prompt).toContainText(
      "Allow Google Analytics to use cookies for more detailed site statistics?",
    );
    await prompt
      .getByRole("link", { name: "Privacy policy and settings" })
      .click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(prompt.getByRole("button", { name: "Decline" })).toBeVisible();
    await expect(
      prompt.getByRole("button", { name: "Allow analytics" }),
    ).toBeVisible();
    expect(
      await page.evaluate((key) => localStorage.getItem(key), preference),
    ).toBeNull();
    await expect(page.locator(frame)).toHaveCount(0);
  });

  test("earlier grants need a new choice, and browser protection still overrides it", async ({
    page,
  }) => {
    await page.route("https://www.googletagmanager.com/**", (route) =>
      route.abort(),
    );
    await page.goto("/search");
    await page.evaluate((key) => {
      localStorage.setItem(key, "allowed");
      // biome-ignore lint/suspicious/noDocumentCookie: Simulate an existing analytics cookie.
      document.cookie = "_ga=old; Path=/";
    }, preference);
    await page.reload();
    const allow = page.getByRole("button", { name: "Allow analytics" });
    await expect(allow).toBeVisible();
    await expect(page.locator(frame)).toHaveCount(0);
    expect(
      (await page.context().cookies()).find((c) => c.name === "_ga"),
    ).toBeUndefined();
    await allow.click();
    await expect(page.locator(frame)).toHaveCount(1);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
    });
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Search" })).toBeVisible();
    await expect(page.locator(frame)).toHaveCount(0);
    await expect(allow).toHaveCount(0);
  });

  test("a saved choice covers direct search visits and completed IME input only", async ({
    page,
  }) => {
    await enable(page, "/search");
    await page.goto("/search?q=VPN");
    await expect
      .poll(() => events(page, "view_search_results"))
      .toEqual([expect.objectContaining({ search_term: "VPN" })]);
    const field = page.getByRole("combobox", { name: "Search" });
    await field.evaluate((element: HTMLInputElement) => {
      element.value = "图书";
      element.dispatchEvent(
        new InputEvent("input", { bubbles: true, isComposing: true }),
      );
    });
    await expect(field).toHaveAttribute("aria-busy", "false");
    expect(new URL(page.url()).searchParams.get("q")).toBe("VPN");
    await field.evaluate((element: HTMLInputElement) => {
      element.value = "图书馆";
      element.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true }),
      );
    });
    await expect
      .poll(() => events(page, "view_search_results"))
      .toEqual([
        expect.objectContaining({ search_term: "VPN" }),
        expect.objectContaining({ search_term: "图书馆" }),
      ]);
    expect(await events(page, "site_navigation")).toHaveLength(0);
    expect(await events(page, "page_view")).toHaveLength(1);
  });

  test("completed searches report public outcomes, preset terms and selections without private text", async ({
    page,
  }) => {
    const item = (id: number) => ({
      id: `secret-${id}`,
      title: `private-name-${id}`,
      description: null,
      href: "/catalog/courses?search=secret-destination",
    });
    await page.route("**/api/search?*", (route) => {
      const q = new URL(route.request().url()).searchParams.get("q");
      if (q === "failed-query") return route.fulfill({ status: 503 });
      const groups = [{ type: "todos", items: [item(0)] }];
      if (q === "vpn")
        groups.push(
          { type: "homeworks", items: [item(1)] },
          { type: "youngEvents", items: [item(2)] },
          { type: "youngOrganizers", items: [item(3)] },
          { type: "rooms", items: [item(4)] },
          { type: "courses", items: [item(5), item(6)] },
        );
      return route.fulfill({ json: { groups } });
    });
    await enable(page, "/search");
    const field = page.getByRole("combobox", { name: "Search" });
    await field.fill("failed-query");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Couldn’t load search results.",
    );
    await expect.poll(() => events(page, "search_error")).toHaveLength(1);
    await field.fill("VPN secret@example.org");
    const results = page.getByRole("option");
    await expect(results).toHaveCount(1);
    await expect
      .poll(() => events(page, "view_search_results"))
      .toEqual([
        expect.objectContaining({
          search_surface: "page",
          result_status: "empty",
          result_count: 0,
        }),
      ]);
    expect((await events(page, "view_search_results"))[0]).not.toHaveProperty(
      "search_term",
    );
    await field.fill("vpn");
    await expect(results).toHaveCount(7);
    await results.last().press("Enter");
    await expect(page).toHaveURL(/catalog\/courses\?search=secret-destination/);
    const views = await events(page, "view_search_results");
    expect(views).toHaveLength(2);
    expect(views[1]).toMatchObject({
      search_term: "VPN",
      result_count: 5,
      result_status: "results",
    });
    expect(await events(page, "select_content")).toEqual([
      expect.objectContaining({
        search_surface: "page",
        content_type: "courses",
        result_position: 2,
      }),
    ]);
    await page.getByRole("button", { name: "Open search" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").fill("private-name");
    await dialog.getByRole("option").click();
    await expect(dialog).toHaveCount(0);
    expect((await events(page, "view_search_results"))[2]).toMatchObject({
      search_surface: "dialog",
      result_count: 0,
    });
    expect(await events(page, "select_content")).toHaveLength(1);
    expect(await events(page, "page_view")).toHaveLength(2);
    const commands = await page
      .locator(frame)
      .evaluate((el: HTMLIFrameElement) =>
        JSON.stringify(el.contentWindow?.dataLayer),
      );
    expect(commands).not.toMatch(
      /secret|private-name|failed-query|todos|homeworks|example\.org/,
    );
  });

  test("filter cycles and history actions use fixed groups without new query page views", async ({
    page,
    baseURL,
  }) => {
    await enable(page, "/catalog/courses");
    const field = page.locator("#course-filters-search");
    for (const query of ["secret-one", "secret-two"]) {
      await field.fill("draft");
      await field.fill(query);
      await field.press("Enter");
      await expect(page).toHaveURL(new RegExp(query));
    }
    await page.goBack();
    await expect(field).toHaveValue("secret-one");
    await page.goForward();
    await expect(field).toHaveValue("secret-two");
    const form = expect.objectContaining({ form_id: "course-filters" });
    expect(await events(page, "form_start")).toEqual([form, form]);
    expect(await events(page, "form_submit")).toEqual([form, form]);
    await expect
      .poll(() => events(page, "site_navigation"))
      .toEqual(
        ["form", "form", "back", "forward"].map((navigation_type) =>
          expect.objectContaining({
            navigation_type,
            from_page: "/catalog/courses",
            page_location: `${baseURL}/catalog/courses`,
          }),
        ),
      );
    expect(await events(page, "page_view")).toHaveLength(1);
    const commands = await page
      .locator(frame)
      .evaluate((el: HTMLIFrameElement) =>
        JSON.stringify(el.contentWindow?.dataLayer),
      );
    expect(commands).not.toMatch(/secret|draft|\?search=/);
  });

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
    ]);
    await expect(policy.locator(frame)).toHaveCount(0);
    await policy.getByRole("button", { name: "Turn off analytics" }).click();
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
    excluded: "其他搜索词不会发送给 Google",
    withdrawal: "撤回后",
    link: "隐私政策",
  },
  {
    locale: "en-US",
    excluded: "We never send other search terms to Google",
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
