import { expect, test } from "@playwright/test";

test("search, account and workspace navigation remain reachable at double text size", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.setViewportSize(
    isMobile ? { width: 667, height: 375 } : { width: 768, height: 900 },
  );
  await page.goto("/workspace/todos");
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });

  const menu = page.getByRole("button", { name: "Menu", exact: true });
  if (!isMobile) {
    if ((await menu.getAttribute("aria-expanded")) !== "true")
      await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
  }
  const profile = page.getByRole("button", { name: "Profile menu" });
  const search = page.getByRole("button", { name: "Open search" });
  await expect(profile).toBeInViewport({ ratio: 1 });
  await expect(search).toBeInViewport({ ratio: 1 });
  const inbox = page.locator("[data-shell-inbox]");
  await expect(inbox).toBeInViewport({ ratio: 1 });
  const [open, bell, account] = await search
    .or(inbox)
    .or(profile)
    .evaluateAll((actions) =>
      actions.map((action) => action.getBoundingClientRect().toJSON()),
    );
  expect(bell.left - open.right).toBeCloseTo(account.left - bell.right);
  await profile.press("Enter");
  const language = page.getByRole("menuitem", { name: "Language selector" });
  const theme = page.getByRole("menuitem", { name: "Theme selector" });
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(language).toBeFocused();
  await expect(language).toBeInViewport();
  await page.keyboard.press("ArrowDown");
  await expect(theme).toBeFocused();
  await expect(theme).toBeInViewport();
  await theme.press("ArrowRight");
  await expect(page.getByRole("menuitemradio", { name: "Dark" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(theme).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(profile).toBeFocused();
  if (isMobile) await search.tap();
  else await search.press("Enter");

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  if (isMobile) {
    await menu.tap();
    await dialog.getByRole("link", { name: "Homework", exact: true }).tap();
    await expect(page).toHaveURL(/\/workspace\/homeworks/);
    await expect(dialog).toBeHidden();
  } else {
    await expect(search).toBeFocused();
    await page.keyboard.press("Control+Shift+K");
    await expect(page.getByRole("searchbox")).toBeFocused();
  }
});

test("the tablet rail reserves its space before an early menu press and remembers the next choice", async ({
  page,
  isMobile,
}) => {
  const tablet = isMobile ? 768 : 1023;
  await page.setViewportSize({ width: tablet, height: 960 });
  const main = page.getByRole("main");
  const menu = page.getByRole("button", { name: "Menu", exact: true });

  // Hold the real application modules until the visitor opens the menu.
  const modules = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/**/*.js", async (route) => {
    await modules.promise;
    await route.continue();
  });
  try {
    await page.goto("/catalog/courses", { waitUntil: "commit" });
    await expect(
      main.getByRole("heading", { name: "Courses", exact: true }),
    ).toBeVisible();
    expect(
      await main.evaluate((element) => element.clientWidth),
    ).toBeGreaterThan(tablet * 0.8);
    await menu.click();
  } finally {
    modules.resolve();
  }

  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Control+b");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.setViewportSize({ width: 1280, height: 960 });
  await page.reload();
  const toggle = page
    .getByRole("button", { name: "Toggle sidebar", exact: true })
    .first();
  await expect(toggle).toBeVisible();
  expect(
    await main.evaluate((element) => element.getBoundingClientRect().left),
  ).toBeLessThan(80);
  await toggle.click();
  await expect
    .poll(() =>
      main.evaluate((element) => element.getBoundingClientRect().left),
    )
    .toBeGreaterThan(200);
});

test("Back and Forward during startup show the selected directory or class", async ({
  page,
}) => {
  const source = "/catalog/sections?search=IS3003";
  const detail = "/catalog/sections/9902001";
  const main = page.getByRole("main");
  const result = main.locator(`a[href="${detail}"]:visible`).first();
  const schedule = main.locator("#arrangements");
  await Promise.all([
    page.waitForResponse("**/_internal/shell-bootstrap"),
    page.goto(source),
  ]);
  await result.click();
  await expect(page).toHaveURL(detail);
  await expect(schedule).toBeVisible();

  // Hold client startup so the server-rendered document must match the URL.
  const entry = "**/_app/immutable/entry/start.*.js";
  const startup = Promise.withResolvers<void>();
  await page.route(entry, async (route) => {
    await startup.promise;
    await route.continue();
  });
  try {
    await Promise.all([
      page.waitForRequest(entry),
      page.reload({ waitUntil: "commit" }),
    ]);
    await expect(schedule).toBeVisible();
    await page.goBack({ waitUntil: "commit" });
    await expect(page).toHaveURL(source);
    await expect(result).toBeVisible();
    await expect(main.getByRole("searchbox")).toHaveValue("IS3003");

    await page.goForward({ waitUntil: "commit" });
    await expect(page).toHaveURL(detail);
    await expect(schedule).toBeVisible();
    const documents: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "document") documents.push(request.url());
    });
    await page.evaluate(() => {
      location.hash = "homework";
    });
    await expect(page).toHaveURL(`${detail}#homework`);
    await page.goBack({ waitUntil: "commit" });
    await expect(page).toHaveURL(detail);
    await expect(schedule).toBeVisible();
    expect(documents).toEqual([]);
  } finally {
    startup.resolve();
  }
});

test("Back restores a missing course bookmark without reloading the document", async ({
  page,
}) => {
  const bookmark = "/catalog/courses/99999999#details";
  const [, response] = await Promise.all([
    page.waitForResponse("**/_internal/shell-bootstrap"),
    page.goto(bookmark),
  ]);
  expect(response?.status()).toBe(404);
  const main = page.getByRole("main");
  const missing = main.getByRole("heading", {
    level: 1,
    name: /not found|未找到/i,
  });
  await expect(missing).toBeVisible();
  const browse = main.getByRole("link", { name: /courses|课程/i });
  await browse.click();
  await expect(page).toHaveURL("/catalog/courses");
  await expect(main.getByRole("searchbox")).toBeVisible();

  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "document") documents.push(request.url());
  });
  await page.goBack();
  await expect(page).toHaveURL(bookmark);
  await expect(missing).toBeVisible();
  await expect(browse).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL("/catalog/courses");
  await expect(main.getByRole("searchbox")).toBeVisible();
  expect(documents).toEqual([]);
});

test("saved events and classes open within their own directories", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto("/workspace/subscriptions/activities");
  await expect(page).toHaveURL("/activities?list=saved&include=organizers");
  const selection = page.locator(
    '[data-directory-lists] [aria-current="page"]',
  );
  await expect(selection).toHaveText("Saved");
  if (isMobile)
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
  const nav = page.locator("[data-shell-navigation]");
  await expect(nav.locator('a[href="/workspace/calendar"]')).toBeVisible();
  await expect(nav.locator('a[href="/activities"]')).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    nav.getByRole("link", { name: "Homework", exact: true }),
  ).toBeVisible();
  await expect(nav.locator('a[href*="?view=organizers"]')).toHaveCount(0);
  for (const directory of ["courses", "teachers", "sections"]) {
    await expect(
      nav.locator(`a[href="/catalog/${directory}?list=saved"]`),
    ).toBeVisible();
  }
  await nav.locator('a[href="/catalog/sections?list=saved"]').click();
  if (isMobile) {
    const academics = page
      .locator("[data-mobile-primary-navigation]")
      .getByRole("link", { name: "Academics" });
    await expect(academics).toHaveAttribute(
      "href",
      "/catalog/sections?list=saved",
    );
    await expect(academics).toHaveAttribute("aria-current", "page");
  }
  await expect(selection).toHaveText("Saved");
  await expect(page).toHaveURL("/catalog/sections?list=saved");
  if (isMobile)
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
  await expect(nav.locator('a[href="/workspace/calendar"]')).toBeVisible();
});

test("daily destinations stay one sidebar click away across modules", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await page.goto("/catalog/sections/9902001");
  const nav = page.locator("[data-shell-navigation]");
  const menu = page.locator("[data-topbar-menu]");
  const destinations = [
    "/campus/map",
    "/catalog/bus",
    "/workspace/calendar",
    "/workspace/homeworks",
    "/workspace/todos",
    "/workspace/exams",
    "/activities",
    "/catalog/sections?list=saved",
  ];
  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) documents.push(request.url());
  });
  for (const href of destinations) {
    await expect(page.locator("[data-shell-inbox]")).toBeVisible();
    if (isMobile) await menu.click();
    await expect(
      nav.locator('[aria-current="page"], [aria-current="location"]'),
    ).toHaveCount(1);
    await expect(nav.locator("[data-navigation-group]")).toHaveCount(5);
    await expect(nav.locator('a[data-navigation-depth="0"]')).toHaveCount(16);
    await expect(nav.locator('[data-navigation-depth="1"]')).toHaveCount(0);
    await nav.locator(`a[href="${href}"]`).click();
    await expect(page).toHaveURL(href);
    if (isMobile) await expect(nav).toBeHidden();
  }
  expect(documents).toEqual([]);
});

test("reselecting Shuttle Bus preserves the journey and history", async ({
  page,
  isMobile,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+08:00"));
  const path = "/catalog/bus?from=1&to=6&date=2026-12-16";
  await page.goto(path);
  const journey = page.locator("[data-bus-journey]");
  await expect(journey).toBeVisible();
  await expect(
    journey.getByRole("heading", { name: /东区.*高新/ }),
  ).toBeVisible();
  const before = await page.evaluate(() => history.length);
  if (isMobile) await page.locator("[data-topbar-menu]").click();
  const nav = page.locator("[data-shell-navigation]");
  await expect(nav.locator('a[href="/workspace/notifications"]')).toHaveCount(
    0,
  );
  await nav.locator('a[href="/catalog/bus"]').press("Enter");
  if (isMobile) await expect(nav).toBeHidden();
  await expect(page).toHaveURL(path);
  await expect(journey).toBeVisible();
  await expect(
    journey.getByRole("heading", { name: /东区.*高新/ }),
  ).toBeVisible();
  expect(await page.evaluate(() => history.length)).toBe(before);
});

test("settings and administration keep local and daily destinations together", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  for (const path of [
    "/account/settings/profile",
    "/admin/moderation?tab=homeworks",
  ]) {
    await page.goto(path);
    if (isMobile) await page.locator("[data-topbar-menu]").click();
    const nav = page.locator("[data-shell-navigation]");
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      path,
    );
    await nav.locator('a[href="/workspace/todos"]').click();
    await expect(page).toHaveURL("/workspace/todos");
  }
});

test.describe("local views", () => {
  test.use({ locale: "zh-CN" });
  test("campus tool labels stay short in the sidebar and mobile menu", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/privacy");
    if (isMobile) await page.locator("[data-topbar-menu]").click();
    const nav = page.locator("[data-shell-navigation]");
    for (const [href, label] of [
      ["/campus/map", "地图"],
      ["/catalog/links", "网站"],
      ["/news", "新闻"],
      ["/notices", "公告"],
    ]) {
      await expect(nav.locator(`a[href="${href}"]`)).toHaveText(label);
    }
  });
  test("directory views keep shared searches when returning to their lists", async ({
    page,
  }) => {
    const nav = page.locator("[data-local-navigation]");
    for (const [path, query, other, list] of [
      ["/activities", "search=read", "活动日历", "活动列表"],
      ["/news", "query=exam", "来源目录", "列表"],
      ["/notices", "query=exam", "来源目录", "列表"],
    ]) {
      await page.goto(`${path}?${query}`);
      await nav.getByRole("link", { name: other, exact: true }).click();
      await expect(nav.locator("[aria-current=page]")).toHaveText(other);
      await nav.getByRole("link", { name: list, exact: true }).click();
      await expect(page).toHaveURL(`${path}?${query}`);
    }
  });

  test("notices expose the updates view and retain the list search", async ({
    page,
  }) => {
    await page.goto("/notices?query=exam");
    const nav = page.locator("[data-local-navigation]");
    const updates = nav.getByRole("link", { name: "公告事项", exact: true });
    await expect(updates).toHaveAttribute(
      "href",
      "/notices/updates?query=exam",
    );
    await updates.click();
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      "/notices/updates?query=exam",
    );
    await nav.getByRole("link", { name: "列表", exact: true }).click();
    await expect(page).toHaveURL("/notices?query=exam");
    await page.goto("/news");
    await expect(
      nav.getByRole("link", { name: "公告事项", exact: true }),
    ).toHaveCount(0);
  });
});

test("news and notices are separate destinations in the publication navigation", async ({
  page,
  isMobile,
}) => {
  await page.goto("/news");
  const nav = page.locator(
    isMobile ? "[data-mobile-peers]" : "[data-shell-navigation]",
  );
  const news = nav.locator('a[href="/news"]');
  const notices = nav.locator('a[href="/notices"]');
  await expect(news).toHaveAttribute("aria-current", "page");
  await expect(notices).not.toHaveAttribute("aria-current");
  await notices.click();
  await expect(page).toHaveURL("/notices");
  await expect(notices).toHaveAttribute("aria-current", "page");
  await expect(news).not.toHaveAttribute("aria-current");
  await page.reload();
  await expect(notices).toHaveAttribute("aria-current", "page");
  await expect(news).not.toHaveAttribute("aria-current");
});
