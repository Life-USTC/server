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

test("the saved events shortcut stays on Home and the calendar feed links to saved sections", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "我的活动" })).toHaveAttribute(
    "href",
    "/activities?list=saved",
  );

  await page.goto("/workspace/calendar");
  if (isMobile)
    await page.getByRole("button", { name: "更多日历操作" }).click();
  const feed = page.getByRole(isMobile ? "menuitem" : "button", {
    name: "复制日历链接",
  });
  await expect(feed).toBeVisible();
  await expect(
    page.getByRole(isMobile ? "menuitem" : "link", { name: "我的活动" }),
  ).toHaveCount(0);
  await feed.click();
  const sections = page
    .getByRole("dialog")
    .getByRole("link", { name: "查看我的班级" });
  const destination = "/catalog/sections?list=saved";
  await expect(sections).toHaveAttribute("href", destination);
  await sections.click();
  await expect(page).toHaveURL(destination);
});

test("a section can open the personal feed through saved sections", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902001");
  await page.getByRole("button", { name: "添加到日历" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "个人日历订阅链接" }).check();
  const personal = dialog.getByRole("link", { name: /前往「我的班级」/ });
  const destination = "/catalog/sections?list=saved&calendarLink=1";
  await expect(personal).toHaveAttribute("href", destination);
  await personal.click();
  await expect(page).toHaveURL(destination);
  await expect(dialog.getByRole("textbox")).toHaveValue(
    /\/api\/calendar-feeds\/.*\.ics/,
  );
});

test("directory links apply selected IDs and instructor counts to matching classes", async ({
  page,
}) => {
  const main = page.locator("main");
  const item = (id: number) =>
    main.locator(`a[href="/catalog/sections/${id}"]:visible`).first();
  for (const [filter, matches, excluded] of [
    ["teacherId=1,3", [9902001, 9902003, 9902004], 9902002],
    ["courseJwId=9901002,9901003", [9902002, 9902003], 9902001],
    ["semesterJwId=9900000,9900999", [9902004, 9902005], 9902001],
    ["teacherCount=0", [9902005], 9902001],
    ["teacherId=1&teacherCount=2", [9902001], 9902004],
  ] as const) {
    await page.goto(`/catalog/sections?${filter}`);
    for (const id of matches) await expect(item(id)).toBeVisible();
    await expect(item(excluded)).toHaveCount(0);
    await expect(item(9902006)).toHaveCount(0);
  }

  // Both instructors teach the same matching class. Neither another
  // instructor in that term nor a class in a different term qualifies.
  await page.goto(
    "/catalog/teachers?sections.teacherId=2&sections.semesterJwId=9900001",
  );
  for (const id of [1, 2]) {
    await expect(
      main.locator(`a[href="/catalog/teachers/${id}"]:visible`).first(),
    ).toBeVisible();
  }
  await expect(
    main.locator('a[href="/catalog/teachers/3"]:visible'),
  ).toHaveCount(0);
  await page.goto(
    "/catalog/teachers?sections.teacherId=2&sections.semesterJwId=9900000",
  );
  await expect(
    main.locator('a[href="/catalog/teachers/1"]:visible'),
  ).toHaveCount(0);
});

test("a co-taught section has one schedule favorite and its teachers keep their own stars", async ({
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
    await expect(tabs.getByRole("link")).toHaveCount(2);
    expect(
      (await (await page.request.get(memberships)).json()).subscription
        .sections,
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ jwId: 9902001 })]),
    );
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
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("课表、考试和作业");
    await confirm
      .getByRole("button", { name: "取消收藏", exact: true })
      .click();
    await expect(stars).toHaveCount(0);
    await page.goto("/catalog/teachers?list=saved");
    await expect(lin).toBeVisible();
    expect(
      (await (await page.request.get(memberships)).json()).subscription
        .sections,
    ).toEqual(
      before.filter((entry: { jwId: number }) => entry.jwId !== 9902001),
    );
  } finally {
    await page.request.put(saved + section);
    await page.request.delete(saved + teacher);
  }
});

test("browser history restores a grouped directory without an extra return row", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 390, height: 640 } : { width: 1320, height: 480 },
  );
  const source = "/catalog/sections?list=saved&groupBy=teacher";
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
  const directory = page.locator(
    '[data-breadcrumbs] a[href="/catalog/sections?list=saved"]',
  );
  await expect(directory).toBeVisible();
  const back = page.getByRole("link", { name: "返回结果", exact: true });
  await expect(back).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(source);
  await expect(target).toBeInViewport();
  await expect.poll(position).toBe(before);
  await page.goForward();
  await expect(page).toHaveURL("/catalog/sections/9902001");
  await expect(directory).toBeVisible();
  await expect(back).toHaveCount(0);
});

test("global saved search, a single directory and a detail page share the same event", async ({
  page,
}) => {
  const event = "event/dev-scenario-young-event";
  const course = "course/9901002";
  const eventLink = 'a[href="/activities/dev-scenario-young-event"]';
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
    const query = page.locator("main input[name=q]");
    await query.fill("第二课堂");
    await query.press("Enter");
    await expect(page).toHaveURL(
      (url) => url.searchParams.get("q") === "第二课堂",
    );
    const filtered = page.url();
    await items.locator(eventLink).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("第二课堂示例活动");
    await expect(page).toHaveURL(filtered);
    await dialog.locator("a[data-activity-page]").click();
    await expect(page).toHaveURL("/activities/dev-scenario-young-event");
    await expect(
      page.getByRole("heading", { name: "第二课堂示例活动", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "返回「第二课堂」的结果" }),
    ).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(filtered);
    await expect(type).toHaveValue("event");
    await expect(query).toHaveValue("第二课堂");
    await expect(items.locator(eventLink)).toBeVisible();
    await page.goto("/activities?list=saved");
    await items.locator(eventLink).click();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL("/activities?list=saved");
    await dialog.locator("a[data-activity-page]").click();
    await expect(page).toHaveURL("/activities/dev-scenario-young-event");
    const star = page
      .locator('[data-save-target="event/dev-scenario-young-event"]:visible')
      .first();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await page.goBack();
    await expect(page).toHaveURL("/activities?list=saved");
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

test("one star schedules an event, remembers disabled reminders and removes it from the calendar", async ({
  page,
}) => {
  const youngId = "dev-scenario-young-event";
  const endpoint = `${saved}event/${youngId}`;
  const calendar =
    "/api/workspace/calendar/events?dateFrom=2026-05-09T00:00:00Z&dateTo=2026-05-11T00:00:00Z";
  const activity = expect.objectContaining({ type: "young_event", youngId });
  const star = page.locator(`[data-save-target="event/${youngId}"]:visible`);
  const settings = page.getByRole("button", { name: "提醒设置", exact: true });
  const deadline = page.getByRole("checkbox", {
    name: "报名截止前 24 小时提醒",
  });
  try {
    await expect(await page.request.delete(endpoint)).toBeOK();
    await page.goto(`/activities/${youngId}`);
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await expect(settings).toHaveCount(0);
    await star.click();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await settings.click();
    await expect(
      page.getByRole("checkbox", { name: "报名开始时提醒" }),
    ).toBeChecked();
    await expect(deadline).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "活动开始前 1 小时提醒" }),
    ).toBeChecked();
    await deadline.click();
    const save = page.getByRole("button", { name: "保存提醒设置" });
    await save.click();
    await expect(save).toBeDisabled();
    const notices = page.getByRole("region", { name: "Notifications" });
    await expect(notices.getByText("已保存", { exact: true })).toBeVisible();
    expect(
      (await (await page.request.get(calendar)).json()).data,
    ).toContainEqual(activity);
    await page.goto("/activities?list=saved");
    const savedRow = page.getByRole("listitem").filter({ has: star });
    await savedRow
      .getByRole("button", { name: "提醒设置", exact: true })
      .click();
    await expect(deadline).not.toBeChecked();
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await star.click();
    await expect(savedRow).toHaveCount(0);
    await expect(page.locator(`a[href="/activities/${youngId}"]`)).toHaveCount(
      0,
    );
    expect(
      (await (await page.request.get(calendar)).json()).data,
    ).not.toContainEqual(activity);
  } finally {
    await page.request.delete(endpoint);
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
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "取消收藏", exact: true })
      .click();
    expect((await write).status()).toBe(409);
    await expect(star).toHaveCount(0);
    expect((await (await page.request.get(endpoint)).json()).saved).toBe(false);
  } finally {
    await context.clearCookies();
    await expect(await page.request.post(signIn, user)).toBeOK();
    await page.request.put(endpoint);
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
    "/catalog/sections?list=saved&groupBy=teacher&sectionCode=IS3003.01";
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
    main.locator('[data-directory-lists] a[aria-current="page"]'),
  ).toHaveAttribute("href", /kind=/);
  await expect(
    main.locator("[data-directory-lists] a:not([aria-current])"),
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
    await expect(
      page.locator("[data-local-navigation] [aria-current=page]"),
    ).toHaveAttribute("href", "/catalog/sections/9902001");
    await expect
      .poll(() =>
        page
          .locator("[data-detail-scroll-container]")
          .evaluate(
            (el) => el.getBoundingClientRect().width <= window.innerWidth,
          ),
      )
      .toBe(true);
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
