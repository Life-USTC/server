import { expect, test } from "@playwright/test";

const signIn = "/api/auth/sign-in/email";
const user = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};
const admin = {
  data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
};
const saved = "/api/workspace/saved-items/";
const section = "section/9902001";
const teacher = "teacher/1";

test.beforeEach(async ({ page }) => {
  await expect(await page.request.post(signIn, user)).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "zh-cn" },
    }),
  ).toBeOK();
});

test("a co-taught class has one bookmark and its teachers have their own bookmarks", async ({
  page,
}) => {
  const memberships = "/api/workspace/subscriptions/current";
  const before = (await (await page.request.get(memberships)).json())
    .subscription.sections;
  const tabs = page.locator("main [data-directory-lists]");
  try {
    await expect(await page.request.delete(saved + section)).toBeOK();
    await expect(await page.request.delete(saved + teacher)).toBeOK();
    await page.goto("/catalog/sections?groupBy=teacher");
    const stars = page.locator('[data-save-target="section/9902001"]:visible');
    await expect(stars).toHaveCount(2);
    await expect(stars.first()).toHaveAttribute("aria-pressed", "false");
    await stars.first().click();
    await expect(stars.last()).toHaveAttribute("aria-pressed", "true");
    await tabs.locator('a[href*="list=saved"]').click();
    await expect(tabs.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      /list=saved/,
    );
    await expect(stars).toHaveCount(2);
    await expect(page.locator("[data-grouped-by=teacher] li")).toHaveCount(2);
    await page
      .locator('main a[href^="/catalog/teachers?sections.list=saved"]')
      .first()
      .click();
    await expect(page).toHaveURL("/catalog/teachers?sections.list=saved");
    const lin = page
      .locator('main a[href="/catalog/teachers/1"]:visible')
      .first();
    await expect(lin).toBeVisible();
    await tabs.locator('a[href*="&list=saved"]').click();
    await expect(lin).toHaveCount(0);
    await page.goto(
      "/catalog/teachers?sections.list=saved&sections.search=密码&search=林",
    );
    await expect(lin).toBeVisible();
    const star = page.locator('[data-save-target="teacher/1"]:visible').first();
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await page.goto("/catalog/sections?list=saved&groupBy=teacher");
    await expect(stars.first()).toHaveAttribute("aria-pressed", "true");
    await stars.last().click();
    await expect(stars).toHaveCount(0);
    await page.goto("/catalog/teachers?list=saved");
    await expect(lin).toBeVisible();
    expect(
      (await (await page.request.get(memberships)).json()).subscription
        .sections,
    ).toEqual(before);
  } finally {
    await page.request.delete(saved + section);
    await page.request.delete(saved + teacher);
  }
});

test("the detail return link restores the selected directory, grouping and reading position", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 390, height: 640 } : { width: 1320, height: 590 },
  );
  const source = "/catalog/sections?list=joined&groupBy=teacher";
  await page.goto(source);
  const target = page
    .locator('[data-grouped-by=teacher] a[href="/catalog/sections/9902001"]')
    .last();
  await target.scrollIntoViewIfNeeded();
  const position = () =>
    page.evaluate(
      () =>
        window.scrollY +
        (document.querySelector("[data-shell-scroll-container]")?.scrollTop ??
          0),
    );
  await expect.poll(position).toBeGreaterThan(0);
  const before = await position();
  await target.click();
  await expect(page).toHaveURL("/catalog/sections/9902001");
  const back = page.locator("[data-directory-return]");
  await expect(back).toHaveAttribute("href", source);
  await back.click();
  await expect(page).toHaveURL(source);
  await expect(target).toBeInViewport();
  await expect.poll(position).toBe(before);
});

test("global saved search, a single directory and a detail page share the same event", async ({
  page,
}) => {
  const event = "event/dev-scenario-young-event";
  const course = "course/9901002";
  const eventLink = 'a[href="/catalog/young-events/dev-scenario-young-event"]';
  const tracked = "/api/workspace/young-event-subscriptions";
  const before = await (await page.request.get(tracked)).json();
  try {
    for (const item of [event, course])
      await expect(await page.request.put(saved + item)).toBeOK();
    await page.goto("/search?list=saved");
    const items = page.locator("[data-personal-results=saved]");
    await expect(items.locator(eventLink)).toBeVisible();
    await expect(
      items.locator('a[href="/catalog/courses/9901002"]'),
    ).toBeVisible();
    const type = page.locator("main select[name=type]");
    await type.selectOption("event");
    await page.locator("main form[role=search] button[type=submit]").click();
    await expect(page).toHaveURL(/type=event/);
    await expect(items.locator(eventLink)).toBeVisible();
    await expect(
      items.locator('a[href="/catalog/courses/9901002"]'),
    ).toHaveCount(0);
    await page.goto("/catalog/young-events?list=saved");
    await items.locator(eventLink).click();
    await expect(page).toHaveURL(
      "/catalog/young-events/dev-scenario-young-event",
    );
    const star = page
      .locator('[data-save-target="event/dev-scenario-young-event"]:visible')
      .first();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await page.locator("[data-directory-return]").click();
    await expect(page).toHaveURL("/catalog/young-events?list=saved");
    await expect(items.locator(eventLink)).toHaveCount(0);
    expect((await (await page.request.get(saved + event)).json()).saved).toBe(
      false,
    );
    expect(await (await page.request.get(tracked)).json()).toEqual(before);
  } finally {
    await page.request.delete(saved + event);
    await page.request.delete(saved + course);
  }
});

test("a private list cannot remove another viewer's bookmark after a session change", async ({
  page,
  context,
}) => {
  const endpoint = saved + section;
  try {
    await expect(await page.request.put(endpoint)).toBeOK();
    await page.goto("/catalog/sections?list=saved&groupBy=semester");
    const star = page
      .locator('[data-save-target="section/9902001"]:visible')
      .first();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await context.clearCookies();
    await expect(await page.request.post(signIn, admin)).toBeOK();
    await expect(await page.request.delete(endpoint)).toBeOK();
    const write = page.waitForResponse(`**${endpoint}`);
    await star.press("Enter");
    expect((await write).status()).toBe(409);
    await expect(star).toHaveCount(0);
    expect((await (await page.request.get(endpoint)).json()).saved).toBe(false);
  } finally {
    await context.clearCookies();
    await expect(await page.request.post(signIn, user)).toBeOK();
    await page.request.delete(endpoint);
  }
});

test("the pinned directory keeps the filter in its URL and shows only the viewer's shortcuts", async ({
  page,
  context,
}) => {
  await context.clearCookies();
  await expect(await page.request.post(signIn, admin)).toBeOK();
  const path = "/api/workspace/link-pins";
  const slug = "icourse";
  const headers = { accept: "application/json" };
  const initial = await (await page.request.get(path)).json();
  try {
    await expect(
      await page.request.post(path, { form: { slug }, headers }),
    ).toBeOK();
    await page.goto("/catalog/links?list=pinned");
    const items = page.locator("main [data-catalog-link-slug]:visible");
    await expect(items).toHaveCount(1);
    await expect(items.first()).toHaveAttribute("data-catalog-link-slug", slug);
    const search = page.locator("#links-filters input[type=search]");
    await search.fill("Blackboard");
    await search.press("Enter");
    await expect(page).toHaveURL(/list=pinned&search=Blackboard/);
    await expect(items).toHaveCount(0);
    await page.reload();
    await expect(search).toHaveValue("Blackboard");
    await page.goBack();
    await expect(page).toHaveURL("/catalog/links?list=pinned");
    await expect(items).toHaveCount(1);
    await page
      .locator('main [data-directory-lists] a[href="/catalog/links"]')
      .click();
    await expect(items.nth(1)).toBeVisible();
  } finally {
    if (!initial.pinnedSlugs.includes(slug))
      await page.request.post(path, {
        form: { slug, action: "unpin" },
        headers,
      });
  }
});

test("joined roles constrain the same class when grouping and browsing its teachers", async ({
  page,
}) => {
  const main = page.getByRole("main");
  const rows = main.locator(
    '[data-grouped-by=teacher] a[href="/catalog/sections/9902001"]',
  );
  const source =
    "/catalog/sections?list=joined&groupBy=teacher&sectionCode=IS3003.01";
  await page.goto(`${source}&kind=auditor`);
  await expect(rows).toHaveCount(0);
  await main.getByRole("button", { name: /^筛选 \d+$/ }).click();
  const dialog = page.getByRole("dialog", { name: "筛选" });
  const role = dialog.locator("[data-filter-field=kind]");
  await expect(role.getByRole("checkbox", { name: "旁听" })).toBeChecked();
  await role.getByRole("checkbox", { name: "普通" }).click();
  await dialog.getByRole("button", { name: "应用筛选" }).click();
  await expect(rows).toHaveCount(2);
  expect(
    new URL(page.url()).searchParams.get("kind")?.split(",").sort(),
  ).toEqual(["auditor", "regular"]);
  await expect(
    main.locator('[data-directory-lists] a[href*="list=saved"]'),
  ).not.toHaveAttribute("href", /kind=/);
  await main.getByRole("link", { name: "查看相关教师" }).click();
  await expect(page).toHaveURL(/\/catalog\/teachers\?/);
  await expect(
    main.locator('a[href="/catalog/teachers/1"]:visible').first(),
  ).toBeVisible();
  const target = new URL(page.url());
  expect(target.searchParams.get("sections.kind")).toEqual("regular,auditor");
  await expect(main.getByText(/班级身份.*旁听/).first()).toBeVisible();
  target.searchParams.set("sections.kind", "auditor");
  await page.goto(target.pathname + target.search);
  await expect(main.locator('a[href="/catalog/teachers/1"]')).toHaveCount(0);
});

test("narrow navigation keeps the current module and local link in view", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  try {
    for (const [path, nav] of [
      ["/catalog/weather", "[data-mobile-peers]"],
      ["/catalog/teachers", "[data-mobile-peers]"],
      ["/catalog/young-organizers", "[data-local-navigation]"],
    ]) {
      await page.setViewportSize({ width: 320, height: 770 });
      await page.goto(path);
      const link = page.locator(`${nav} [aria-current=page]`);
      await expect(link).toHaveAttribute("href", path);
      for (const [width, zoom] of [
        [320, 100],
        [390, 100],
        [390, 200],
      ]) {
        await page.setViewportSize({ width, height: 770 });
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = `${size}%`;
        }, zoom);
        await expect(link).toBeInViewport({ ratio: 1 });
        await expect
          .poll(() =>
            link.evaluate((item) => {
              const strip = item.parentElement?.getBoundingClientRect();
              const rect = item.getBoundingClientRect();
              return (
                !!strip &&
                rect.left >= strip.left - 1 &&
                rect.right <= strip.right + 1 &&
                document.documentElement.scrollWidth <= innerWidth
              );
            }),
          )
          .toBe(true);
      }
    }
    await page.goto("/catalog/sections/9902001");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await expect(page.locator("[data-local-navigation]")).toHaveCount(0);
    const headings = page.locator("#arrangements h2");
    await expect(headings).toHaveCount(4);
    await expect
      .poll(() =>
        headings.evaluateAll((items) =>
          items.every((item) => item.scrollWidth <= item.clientWidth),
        ),
      )
      .toBe(true);
  } finally {
    await page.request.post("/api/account/preferences", {
      data: { locale: "zh-cn" },
    });
  }
});
