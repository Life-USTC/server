import { expect, type Page, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("school services are searchable and resolve to their official destinations", async ({
  page,
  request,
}) => {
  const serviceSlugs = [
    "classroom-availability",
    "campus-payments",
    "teaching-evaluation",
    "union-ticketing",
    "learning-resources",
    "meeting-services",
    "electronic-signature",
    "library-catalog",
    "gaoxin-study-room-booking",
    "campus-map",
  ];
  const destinations = [
    {
      slug: "visitor-entry",
      titles: { "zh-cn": "亲友入校", "en-us": "Visitor Entry" },
      url: "https://id.ustc.edu.cn/cas/login?service=https%3A%2F%2Fbwcqyrx.ustc.edu.cn%2Fweixin%2Fvalidate",
    },
    {
      slug: "campus-network-self-service",
      titles: {
        "zh-cn": "校园网络自助",
        "en-us": "Campus Network Self-Service",
      },
      url: "https://zczx.ustc.edu.cn/",
    },
    {
      slug: "student-travel-registration",
      titles: {
        "zh-cn": "学生离返校登记",
        "en-us": "Student Departure and Return Registration",
      },
      url: "https://lfxdj.ustc.edu.cn/",
    },
    {
      slug: "west-study-room-booking",
      titles: {
        "zh-cn": "西区研讨室预约",
        "en-us": "West Campus Study Room Booking",
      },
      url: "https://ic.lib.ustc.edu.cn/",
    },
    {
      slug: "vista-global-learning",
      titles: {
        "zh-cn": "全球化学习平台 VISTA",
        "en-us": "VISTA Global Learning Platform",
      },
      url: "https://vista.ustc.edu.cn/",
    },
    {
      slug: "language-activity-booking",
      titles: { "zh-cn": "外语活动预约", "en-us": "Language Activity Booking" },
      url: "https://roombooking.cmet.ustc.edu.cn/protal/",
    },
    {
      slug: "student-housing",
      titles: { "zh-cn": "学生之家", "en-us": "Student Housing" },
      url: "https://zhusu.ustc.edu.cn/homedl/sso-client/index",
    },
    {
      slug: "sports-venue-booking",
      titles: {
        "zh-cn": "体育场馆预约指南",
        "en-us": "Sports Venue Booking Guide",
      },
      url: "https://bwc.ustc.edu.cn/2025/1120/c39434a709626/page.htm",
    },
    {
      slug: "study-guidance",
      titles: { "zh-cn": "学业指导中心", "en-us": "Academic Guidance Center" },
      url: "https://xyzd.ustc.edu.cn/",
    },
  ];
  for (const locale of ["zh-cn", "en-us"] as const) {
    const response = await request.get(`/api/catalog/links?locale=${locale}`);
    await expect(response).toBeOK();
    const { links } = await response.json();
    expect(links).toEqual(
      expect.arrayContaining(
        serviceSlugs.map((slug) => expect.objectContaining({ slug })),
      ),
    );
    for (const { slug, titles, url } of destinations) {
      expect(links).toContainEqual(
        expect.objectContaining({ slug, title: titles[locale], url }),
      );
    }
  }

  await page.goto("/catalog/links");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  const apply = main.getByRole("button", {
    name: "Apply filters",
    exact: true,
  });
  for (const { slug, titles, url } of destinations) {
    const resolve = `/api/catalog/links/resolve?slug=${slug}`;
    const redirect = await request.get(resolve, { maxRedirects: 0 });
    expect(redirect.status()).toBe(307);
    expect(redirect.headers().location).toBe(url);

    const title = titles["en-us"];
    await search.fill(title);
    await apply.click();
    await expect(main.getByRole("link", { name: title })).toHaveAttribute(
      "href",
      resolve,
    );
  }
  await expect(
    main.getByRole("link", { name: /^Academic Affairs System/ }),
  ).toHaveCount(0);
});

test("website cards and list share categories, icons, and filters", async ({
  page,
  request,
}) => {
  const response = await request.get("/api/catalog/links?locale=en-us");
  await expect(response).toBeOK();
  const { links } = (await response.json()) as { links: { slug: string }[] };
  const expected = links
    .map(({ slug }) => `/api/catalog/links/resolve?slug=${slug}`)
    .sort();

  await page.goto("/catalog/links");
  const main = page.getByRole("main");
  const cards = main.getByRole("radio", { name: "Cards", exact: true });
  const list = main.getByRole("radio", { name: "List", exact: true });
  const search = main.getByRole("searchbox");
  const apply = main.getByRole("button", {
    name: "Apply filters",
    exact: true,
  });
  const destinations = main.locator(
    'a[href^="/api/catalog/links/resolve?slug="]:visible',
  );
  const icons = main.locator('[data-slot="catalog-link-icon"] svg:visible');

  await expect(cards).toBeChecked();
  await expect(destinations).toHaveCount(expected.length);
  const cardUrls = await destinations.evaluateAll((anchors) =>
    anchors.map((anchor) => anchor.getAttribute("href")).sort(),
  );
  expect(cardUrls).toEqual(expected);
  await expect(icons).toHaveCount(expected.length);

  const library = main.getByRole("link", {
    name: /^West Campus Study Room Booking/,
  });
  const language = main.getByRole("link", {
    name: /^Language Activity Booking/,
  });
  await search.fill("booking");
  await apply.click();
  await expect(library).toBeVisible();
  await expect(language).toBeVisible();

  await main.getByRole("button", { name: "Filter and sort" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("checkbox", { name: "Library & Study Spaces", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await expect(language).toHaveCount(0);

  await list.click();
  await expect(list).toBeChecked();
  await expect(search).toHaveValue("booking");
  await expect(library).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=west-study-room-booking",
  );
  await expect(language).toHaveCount(0);

  await page.reload();
  await expect(list).toBeChecked();
  await expect(search).toHaveValue("booking");
  await expect(library).toBeVisible();
  await expect(language).toHaveCount(0);
  await main.getByRole("button", { name: "Filter and sort" }).click();
  await dialog.getByTitle("Clear", { exact: true }).click();
  await expect(page).toHaveURL("/catalog/links");
  await expect(icons).toHaveCount(expected.length);
  const listUrls = await destinations.evaluateAll((anchors) =>
    [...new Set(anchors.map((anchor) => anchor.getAttribute("href")))].sort(),
  );
  expect(listUrls).toEqual(expected);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await search.fill("vista.ustc.edu.cn");
  await apply.click();
  await expect(
    main.getByRole("link", { name: /^VISTA Global Learning Platform/ }),
  ).toBeVisible();
  await list.press("ArrowLeft");
  await expect(cards).toBeFocused();
  await expect(cards).toBeChecked();
  await expect(destinations).toHaveCount(1);

  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await apply.evaluate((button) => button.scrollIntoView({ block: "center" }));
  const filter = main.getByRole("button", { name: "Filter and sort" });
  for (const control of [search, apply, filter, cards, list]) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await search.fill("booking");
  await search.press("Enter");
  await expect(library).toBeVisible();
});

test("a website pinned in cards can be unpinned in the list", async ({
  context,
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();

  const title = "West Campus Study Room Booking";
  const preferences = Promise.withResolvers<void>();
  const requested = page.waitForRequest("**/_internal/catalog/links/viewer*");
  await page.route("**/_internal/catalog/links/viewer*", async (route) => {
    await preferences.promise;
    await route.continue();
  });
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  try {
    await page.goto("/catalog/links", { waitUntil: "domcontentloaded" });
    await requested;
    await search.fill(title);
  } finally {
    preferences.resolve();
  }
  const pin = main.getByRole("button", { name: `Pin ${title}`, exact: true });
  const unpin = main.getByRole("button", {
    name: `Unpin ${title}`,
    exact: true,
  });
  await expect(
    main.locator('form[action="/api/workspace/link-pins"]').first(),
  ).toBeAttached();
  await expect(search).toHaveValue(title);
  await expect(search).toBeFocused();

  await context.setOffline(true);
  try {
    await pin.click();
    const alert = main.getByRole("alert");
    await expect(alert).toHaveText("Couldn’t save this shortcut. Try again.");
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(pin).toBeEnabled();
  } finally {
    await context.setOffline(false);
  }

  await pin.press("Enter");
  await expect(unpin).toBeFocused();
  await expect(main.getByRole("alert")).toHaveCount(0);
  await main
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await main.getByRole("radio", { name: "List", exact: true }).click();
  await expect(unpin).toBeVisible();

  // Finishing a save must not take focus back from a new search.
  const pending = Promise.withResolvers<void>();
  const saving = page.waitForRequest("**/api/workspace/link-pins");
  await page.route(
    "**/api/workspace/link-pins",
    async (route) => {
      await pending.promise;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await unpin.click();
    await saving;
    await search.focus();
  } finally {
    pending.resolve();
  }
  await expect(pin).toBeVisible();
  await expect(search).toBeFocused();
  expect(context.pages()).toHaveLength(1);
});

test("an open website directory cannot pin a shortcut for a different account", async ({
  context,
  page,
}) => {
  const pins = "/api/workspace/link-pins";
  const preferences = "/_internal/catalog/links/viewer";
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
  const loaded = page.waitForResponse(`**${preferences}*`);
  await page.goto("/catalog/links");
  const response = await loaded;
  const viewer = response.request().headers()["x-life-expected-viewer"];
  const projection = await response.json();
  expect(projection).toEqual({
    signedIn: true,
    pinnedSlugs: (await (await page.request.get(pins)).json()).pinnedSlugs,
    clickStats: expect.any(Object),
  });
  const action = page.getByRole("button", {
    name: "Pin West Campus Study Room Booking",
    exact: true,
  });
  await expect(action).toBeVisible();

  await context.clearCookies();
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const before = await page.request.get(pins);
  await expect(before).toBeOK();
  const save = page.waitForResponse(`**${pins}`);
  await action.press("Enter");
  expect((await save).status()).toBe(409);
  expect(await (await page.request.get(pins)).json()).toEqual(
    await before.json(),
  );
  await expect(action).toBeDisabled();
  const reload = page
    .getByRole("alert")
    .getByRole("button", { name: "Reload page" });
  await expect(reload).toBeFocused();
  await expect(reload).toHaveAccessibleDescription(
    "Your account changed. Reload to see your shortcuts.",
  );
  await expect(reload).toBeInViewport({ ratio: 1 });

  // The recovery action must survive filtering out the affected row.
  const main = page.getByRole("main");
  await main.getByRole("searchbox").fill("Blackboard");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(action).toHaveCount(0);
  await expect(reload).toBeInViewport();
  expect(viewer).toBeTruthy();
  const stale = await page.request.get(response.url(), {
    headers: { "x-life-expected-viewer": viewer },
  });
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toEqual({ signedIn: false, links: null });
  await reload.press("Enter");
  await expect(reload).toBeHidden();
  await expect(main.getByRole("searchbox")).toHaveValue("Blackboard");
  await expect(action).toHaveCount(0);
  await main.getByRole("searchbox").clear();
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(action).toBeEnabled();
});

test("room and shuttle directories link to school services", async ({
  page,
}) => {
  await page.goto("/catalog/rooms");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: "Free Classrooms", exact: true }),
  ).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=classroom-availability",
  );
  const campusMap = main.getByRole("link", { name: "Campus Map", exact: true });
  await expect(campusMap).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=campus-map",
  );

  await page.goto("/catalog/bus");
  await expect(campusMap).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=campus-map",
  );
});

test("activities retain official ticketing when registration closes", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-05-09T15:58:00Z") });
  await page.goto("/catalog/young-events/dev-scenario-young-event");
  const main = page.getByRole("main");
  const ticketing = main.getByRole("link", {
    name: "Union Ticketing",
    exact: true,
  });
  await expect(ticketing).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=union-ticketing",
  );
  await expect(
    main.getByRole("link", { name: "Register", exact: true }),
  ).toHaveAttribute("href", "https://young.ustc.edu.cn");

  await expect(main.getByText("Upcoming", { exact: true })).toHaveCount(0);
  await expect(
    main.getByText("Registration open", { exact: true }),
  ).toBeVisible();

  await page.clock.fastForward(120_000);
  await expect(
    main.getByText("Registration closed", { exact: true }),
  ).toBeVisible();
  await expect(
    main.getByText("Registration open", { exact: true }),
  ).toHaveCount(0);
  await expect(
    main.getByRole("link", { name: "Register", exact: true }),
  ).toHaveCount(0);
  await expect(
    main.getByRole("link", { name: "View official activity" }),
  ).toHaveAttribute("href", "https://young.ustc.edu.cn");
  await expect(ticketing).toBeVisible();

  await page.goto("/catalog/young-events/dev-scenario-young-series-b");
  await expect(main.getByText("In progress", { exact: true })).toHaveCount(0);
  await expect(
    main.getByText("Historical activity list", { exact: true }),
  ).toBeVisible();

  await page.goto("/catalog/young-events/dev-scenario-young-event-ended");
  await expect(ticketing).toHaveCount(0);
  await expect(
    main.getByRole("figure", { name: "Event timeline" }),
  ).toHaveCount(0);
  await expect(main.getByText("Event time · Time unknown")).toBeVisible();
  await expect(
    main.getByText("Historical activity list", { exact: true }),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: "Register", exact: true }),
  ).toHaveCount(0);
});

test("activity rows and details agree on one status and show only known dates", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-13T09:00:00+08:00"));
  const main = page.getByRole("main");
  const list = `/catalog/young-events?search=${encodeURIComponent("社团周末")}`;
  await page.goto(list);
  for (const [name, status, hidden] of [
    ["围棋交流", "In progress", "Registration closed"],
    ["校园摄影", "Registration closed", "Upcoming"],
    ["午间音乐会", "Upcoming", "Registration open"],
    ["读书会", "In progress", "Registration open"],
  ]) {
    const event = page
      .getByRole("link", { name: new RegExp(name) })
      .and(page.locator('a[href^="/catalog/young-events/"]'));
    const row = main
      .getByRole("row")
      .or(main.getByRole("listitem"))
      .filter({ has: event });
    await expect(row.getByText(status, { exact: true })).toBeVisible();
    await expect(row.getByText(hidden, { exact: true })).toHaveCount(0);
    await event.click();
    await expect(
      main.getByRole("heading", { name: new RegExp(name) }),
    ).toBeVisible();
    await expect(main.getByText(status, { exact: true })).toBeVisible();
    await expect(main.getByText(hidden, { exact: true })).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: "View official activity" }),
    ).toHaveAttribute("href", "https://young.ustc.edu.cn");
    await expect(
      main.getByRole("link", { name: "Register", exact: true }),
    ).toHaveCount(0);
    const timeline = main.getByRole("figure", { name: "Event timeline" });
    await expect(timeline.getByText("Event starts")).toBeVisible();
    await expect(timeline.getByText("Event ends")).toBeVisible();
    await expect(timeline.getByText("Signup opens")).toHaveCount(
      name === "校园摄影" ? 1 : 0,
    );
    await expect(timeline.getByText("Signup deadline")).toHaveCount(
      name === "校园摄影" ? 1 : 0,
    );
    await expect(main.getByText("No registration required")).toHaveCount(
      name === "午间音乐会" ? 1 : 0,
    );
    await expect(
      main.getByText("Registration window", { exact: true }),
    ).toHaveCount(name === "读书会" || name === "围棋交流" ? 1 : 0);
    await page.goBack();
  }
});

function endpoint(page: Page, side: "From" | "To") {
  return page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`^${side}\\s`) });
}

async function chooseCampus(page: Page, side: "From" | "To", campus: string) {
  await endpoint(page, side).click();
  await page
    .getByRole("dialog", { name: new RegExp(`^${side}\\s`) })
    .getByRole("button", { name: campus, exact: true })
    .click();
}

async function expectJourney(page: Page, start: string, end: string) {
  await expect(endpoint(page, "From")).toContainText(start);
  await expect(endpoint(page, "To")).toContainText(end);
}

async function showSchedule(page: Page) {
  await page.getByRole("tab", { name: "Full timetable", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Next departure" }),
  ).toHaveCount(0);
}

async function showUpcoming(page: Page) {
  await page.getByRole("tab", { name: "Upcoming", exact: true }).click();
  await expect(page.getByRole("table", { name: "Campus shuttle" })).toHaveCount(
    0,
  );
}

const scheduleTitle =
  /^\d{4}-\d{2}-\d{2} · In term · (Weekday|Saturday|Sunday)$/;

test.describe("guest shuttle journeys", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const key = "life-ustc:recent-bus-route:v1";
      if (localStorage.getItem(key)) return;
      localStorage.setItem(
        key,
        JSON.stringify({ startCampusId: 1, endCampusId: 2 }),
      );
    });
  });

  test("quick journeys and return links preserve the usual stops", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+08:00"));
    await page.goto("/catalog/bus");
    const live = page.getByRole("region", { name: "Next departure" });
    await expect(
      page.getByRole("table", { name: "Campus shuttle" }),
    ).toHaveCount(0);
    await expect(live.getByText("12:50")).toHaveCount(1);
    const ordinarySize = await live
      .getByRole("table")
      .evaluate((el) => getComputedStyle(el).fontSize);
    await expect(live.locator("time")).toHaveCSS("font-size", ordinarySize);
    await expect(endpoint(page, "From").getByText("东区")).toHaveCSS(
      "font-size",
      ordinarySize,
    );
    await expect(live.getByRole("columnheader")).toHaveText([
      "Route",
      "Departs",
      "Arrives",
    ]);
    await expect(live.getByRole("row")).toHaveCount(4);
    await expect(live.getByRole("rowheader")).toHaveText([
      "东区 → 北区 → 西区",
      "东区 → 西区 → 先研院 → 高新",
    ]);
    const highlighted = live.getByRole("rowheader").first().locator("strong");
    await expect(highlighted).toHaveText(["东区", "西区"]);
    await expect(highlighted.first()).toHaveCSS("font-weight", "700");
    await expect(highlighted.first()).toHaveCSS("font-size", ordinarySize);
    const north = live.locator("tbody").filter({ hasText: "北区" });
    await expect(north.getByRole("rowheader")).toHaveAttribute("rowspan", "2");
    await expect(north.locator("td:first-of-type")).toHaveText([
      "11:35",
      "12:15",
    ]);
    await chooseCampus(page, "To", "高新");
    await expect(page).toHaveURL("/catalog/bus?from=1&to=6");
    await chooseCampus(page, "From", "西区");
    await expect(page).toHaveURL("/catalog/bus?from=2&to=6");
    await expectJourney(page, "西区", "高新");
    await expect(highlighted).toHaveText(["西区", "高新"]);
    await page.getByRole("button", { name: "Reverse" }).press("Enter");
    await expect(page).toHaveURL("/catalog/bus?from=6&to=2");
    await expect(highlighted).toHaveText(["高新", "西区"]);
    await showSchedule(page);
    await expect(
      page
        .getByRole("table", { name: "Campus shuttle" })
        .getByRole("rowheader")
        .first()
        .locator("strong"),
    ).toHaveText(["高新", "西区"]);
    await page.reload();
    await expectJourney(page, "高新", "西区");
    await expect(live.locator("time")).toBeVisible();
    await page
      .getByRole("main")
      .getByRole("link", { name: "Transit map" })
      .click();
    await expect(page).toHaveURL("/catalog/bus/map?from=6&to=2");
    const direction = page.getByRole("button", { name: "高新 → 西区" });
    await expect(direction).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "All routes" }).click();
    await expect(direction).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("link", { name: "Back to timetable" }).click();
    await expect(page).toHaveURL("/catalog/bus?from=6&to=2");
    await chooseCampus(page, "From", "西区");
    await expectJourney(page, "西区", "高新");
    await chooseCampus(page, "From", "东区");
    await expectJourney(page, "东区", "高新");
    await page.goto("/catalog/bus?from=99999&to=6");
    await expectJourney(page, "东区", "西区");
  });

  test("customize campus shortcuts and keep a default through round trips", async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+08:00"));
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/catalog/bus");
    const main = page.getByRole("main");
    await endpoint(page, "From").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    const pins = page.getByRole("group", { name: "Frequent campuses" });
    await pins.getByRole("button", { name: "高新", exact: true }).click();
    await pins.getByRole("button", { name: "西区" }).click();
    const done = page
      .getByRole("dialog")
      .getByRole("button", { name: "Done", exact: true });
    await expect(done).toBeDisabled();
    await pins.getByRole("button", { name: "太湖路园区" }).click();
    await done.click();
    await page.reload();
    await endpoint(page, "From").click();
    await expect(
      pins.getByRole("button", { name: "高新", exact: true }),
    ).toHaveCount(0);
    await expect(
      pins.getByRole("button", { name: "太湖路园区" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Reverse" }).click();
    await chooseCampus(page, "From", "太湖路园区");
    await expectJourney(page, "太湖路园区", "东区");
    await main.getByRole("button", { name: "Set as default" }).click();
    await page.getByRole("button", { name: "Reverse" }).click();
    await expectJourney(page, "东区", "太湖路园区");
    await endpoint(page, "To").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Default journey/ })
      .click();
    await expectJourney(page, "太湖路园区", "东区");
    await page.getByRole("button", { name: "Reverse" }).click();
    await showSchedule(page);
    await main.getByRole("button", { name: "Apply filters" }).click();
    await page.goto("/catalog/bus");
    await expectJourney(page, "太湖路园区", "东区");
    await endpoint(page, "From").click();
    await expect(pins.getByRole("button", { name: "西区" })).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

  test("find the next shuttle after the last Friday departure", async ({
    page,
    isMobile,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-11T23:00:00+08:00"));
    await page.goto("/catalog/bus");
    const summary = page.getByRole("region", { name: "Next departure" });
    await expect(summary).toContainText("2026-12-12");
    await expect(summary).toContainText("Beijing time");
    const departure = summary.locator("time");
    await expect(departure).toHaveText("06:50");
    await expect(departure).toHaveAttribute(
      "datetime",
      "2026-12-11T22:50:00.000Z",
    );

    await showSchedule(page);
    const table = page.getByRole("table", { name: "Campus shuttle" });
    const date = page.getByRole("button", { name: scheduleTitle });
    const next = page.getByRole("button", { name: "Next day", exact: true });
    await expect(date).toHaveText("2026-12-11 · In term · Weekday");
    await next.click();
    await expect(date).toHaveText("2026-12-12 · In term · Saturday");
    await expect(table).toContainText("06:50");
    await date.click();
    await page
      .getByRole("gridcell", { name: "Sunday, December 13, 2026" })
      .click();
    await expect(date).toHaveText("2026-12-13 · In term · Sunday");
    await expect(summary).toHaveCount(0);
    await expect(table.getByRole("cell", { name: "06:50" })).toBeVisible();
    const trips = table
      .getByRole("row")
      .filter({ has: page.getByRole("cell") });
    await expect(trips).toHaveCount(10);
    await expect(trips.first()).toContainText("06:50");
    await expect(trips.first()).toHaveCSS("opacity", "1");
    await expect(trips.first()).not.toHaveClass(/bg-muted/);

    // With enlarged type a sticky toolbar must leave the schedule reachable.
    await page.setViewportSize(
      isMobile ? { width: 320, height: 640 } : { width: 640, height: 320 },
    );
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "175%";
    });
    await next.click();
    await expect(date).toHaveText("2026-12-14 · In term · Weekday");
    // Monday is a weekday too, but at 23:00 Friday its morning trips still matter.
    await expect(table.getByRole("cell", { name: "06:50" })).toBeVisible();
    await page
      .getByRole("button", { name: "Previous day", exact: true })
      .click();
    await expect(date).toHaveText("2026-12-13 · In term · Sunday");
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(date).toHaveText("2026-12-11 · In term · Weekday");
    await expect(table).toContainText("No more departures today");
    await expect(table.getByRole("cell", { name: "06:50" })).toHaveCount(0);
  });

  test("browse across the first effective shuttle date", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-07-31T23:00:00+08:00"));
    await page.goto("/catalog/bus");
    await showSchedule(page);
    const unavailable = page.getByText(
      "No shuttle timetable is in effect on this date.",
    );
    await expect(unavailable).toBeVisible();
    await page.getByRole("button", { name: "Next day", exact: true }).click();
    await expect(unavailable).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "07:30" })).toBeVisible();
    await page
      .getByRole("button", { name: "Previous day", exact: true })
      .click();
    await expect(unavailable).toBeVisible();
    await expect(page.getByRole("cell", { name: "07:30" })).toHaveCount(0);
  });

  test("filter the shuttle timetable without changing the live departure", async ({
    page,
    isMobile,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-15T20:05:00+08:00"));
    await page.goto("/catalog/bus");
    const table = page.getByRole("table", { name: "Campus shuttle" });
    const gaoxinTrip = table.getByRole("cell", { name: "21:20", exact: true });
    const northTrip = table.getByRole("cell", { name: "20:10", exact: true });
    const lateNorthTrip = table.getByRole("cell", {
      name: "21:15",
      exact: true,
    });
    const rowForDeparture = (departure: string) =>
      table.getByRole("row").filter({
        has: page.getByRole("cell", { name: departure, exact: true }),
      });
    const lateNorthRow = rowForDeparture("21:15");
    const summary = page.getByRole("region", { name: "Next departure" });
    const liveDeparture = summary.locator("time");
    const plannerActions = page.locator("[data-planner-actions]");
    const apply = plannerActions.getByRole("button", { name: "Apply filters" });
    const clear = plannerActions.getByRole("button", {
      name: "Clear",
      exact: true,
    });
    const routes = page.getByRole("button", { name: "Routes", exact: true });
    const routePicker = page.getByRole("dialog", { name: "Routes" });
    const stops = page.getByRole("button", { name: "Stops", exact: true });
    const stopPicker = page.getByRole("dialog", { name: "Stops" });
    const northArrival = stopPicker.getByLabel("北区 · Arrive at", {
      exact: true,
    });
    const applyDraft = () => (isMobile ? apply.tap() : apply.press("Enter"));

    await expect(liveDeparture).toHaveAttribute(
      "datetime",
      "2026-12-15T12:10:00.000Z",
    );
    await showSchedule(page);
    await expect(gaoxinTrip).toBeVisible();
    await expect(northTrip).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText([
      "Route",
      "Departs",
      "Arrives",
    ]);
    await expect(table.getByRole("rowheader")).toHaveText([
      "东区 → 北区 → 西区",
      "东区 → 西区 → 先研院 → 高新",
      "东区 → 北区 → 西区",
    ]);
    const firstRoute = table.getByRole("rowheader").first();
    await expect(firstRoute.locator("strong")).toHaveText(["东区", "西区"]);
    await expect(firstRoute).toHaveAttribute("rowspan", "2");
    await expect(table.getByRole("row").locator("td:first-of-type")).toHaveText(
      ["20:10", "21:15", "21:20", "22:05", "22:10"],
    );
    await expect(table.locator("td:last-child")).toHaveText([
      "~20:20",
      "~21:25",
      "21:30",
      "22:15",
      "~22:20",
    ]);
    const estimateHint = page.getByText("~ marks an estimated time");
    await expect(estimateHint).toBeVisible();
    const ordinaryBackground = await lateNorthRow.evaluate(
      (row) => getComputedStyle(row).backgroundColor,
    );
    await expect(rowForDeparture("20:10")).not.toHaveCSS(
      "background-color",
      ordinaryBackground,
    );

    await routes.click();
    await routePicker
      .getByRole("checkbox", { name: /^东区.*北区.*西区$/ })
      .check();
    await page.keyboard.press("Escape");
    await expect(gaoxinTrip).toBeVisible();
    await applyDraft();
    await expect(gaoxinTrip).toHaveCount(0);
    await expect(northTrip).toBeVisible();

    await routes.click();
    await routePicker.getByRole("checkbox", { name: /^东区.*高新$/ }).check();
    await page.keyboard.press("Escape");
    await expect(gaoxinTrip).toHaveCount(0);
    await applyDraft();
    await expect(gaoxinTrip).toBeVisible();
    await expect(northTrip).toBeVisible();

    await stops.click();
    await stopPicker
      .getByRole("group", { name: "北区 · Pass through" })
      .getByRole("checkbox", { name: "Yes" })
      .check();
    await stopPicker
      .getByRole("combobox", { name: /^北区 · Arrive at/ })
      .selectOption("gte");
    await northArrival.fill("21:00");
    await page.keyboard.press("Escape");
    await expect(gaoxinTrip).toBeVisible();
    await expect(northTrip).toBeVisible();
    await applyDraft();
    await expect(gaoxinTrip).toHaveCount(0);
    await expect(northTrip).toHaveCount(0);
    await expect(lateNorthTrip).toBeVisible();
    await expect(lateNorthRow.getByRole("cell")).toHaveText([
      "21:15",
      "~21:25",
    ]);
    await expect(estimateHint).toBeVisible();
    await expect(table.getByRole("rowheader")).toHaveText([
      "东区 → 北区 → 西区",
    ]);
    await expect(table.getByRole("rowheader")).toHaveAttribute("rowspan", "2");
    await expect(lateNorthRow).not.toHaveCSS(
      "background-color",
      ordinaryBackground,
    );

    await stops.click();
    await northArrival.clear();
    await page.keyboard.press("Escape");
    await applyDraft();
    await expect(northTrip).toBeVisible();
    await expect(gaoxinTrip).toHaveCount(0);

    await stops.click();
    await northArrival.fill("23:59");
    await page.keyboard.press("Escape");
    await expect(stopPicker).toBeHidden();
    await applyDraft();
    const filterEmpty = table.getByText(
      "No trips match the timetable filters. Change or clear the filters above.",
    );
    const reverse = table.getByRole("button", { name: "Reverse direction" });
    await expect(filterEmpty).toBeVisible();
    await expect(reverse).toHaveCount(0);
    await showUpcoming(page);
    await expect(liveDeparture).toHaveAttribute(
      "datetime",
      "2026-12-15T12:10:00.000Z",
    );
    await showSchedule(page);
    await expect(routes).toBeVisible();
    await expect(stops).toBeVisible();

    await clear.click();
    await expect(filterEmpty).toBeVisible();
    await applyDraft();
    await expect(gaoxinTrip).toBeVisible();
    await expect(northTrip).toBeVisible();
    await expect(filterEmpty).toHaveCount(0);

    await stops.click();
    await stopPicker
      .getByRole("group", { name: "北区 · Pass through" })
      .getByRole("checkbox", { name: "No" })
      .check();
    await page.keyboard.press("Escape");
    await chooseCampus(page, "From", "北区");
    await expect(rowForDeparture("~21:20").getByRole("cell")).toHaveText([
      "~21:20",
      "~21:25",
    ]);
    await expect(estimateHint).toBeVisible();
    await chooseCampus(page, "To", "太湖路园区");
    await expect(table).toContainText("No routes serve that stop pair");
    await expect(reverse).toHaveCount(0);
    await expect(filterEmpty).toHaveCount(0);
    await showUpcoming(page);
    await expect(liveDeparture).toHaveCount(0);
    await expect(summary).toContainText("No direct shuttle in this direction");
  });

  test("change a shuttle route on a small screen and retry an offline departure", async ({
    page,
    context,
    isMobile,
  }) => {
    await page.setViewportSize(
      isMobile ? { width: 320, height: 640 } : { width: 640, height: 320 },
    );
    await page.clock.setFixedTime(new Date("2026-12-13T19:45:00+08:00"));
    await page.goto("/catalog/bus");
    const summary = page.getByRole("region", { name: "Next departure" });
    const departure = summary.locator("time");
    await expect(departure).toHaveText("21:15");
    const reverse = page.getByRole("button", { name: "Reverse" });
    const targets = endpoint(page, "From").or(endpoint(page, "To")).or(reverse);
    await expect
      .poll(() =>
        targets.evaluateAll((elements) =>
          elements
            .filter((element) => {
              const { x, y, width, height } = element.getBoundingClientRect();
              return (
                width < 44 ||
                height < 44 ||
                !element.contains(
                  document.elementFromPoint(x + width / 2, y + height / 2),
                )
              );
            })
            .map(
              (element) =>
                element.getAttribute("aria-label") ?? element.textContent,
            ),
        ),
      )
      .toEqual([]);

    try {
      await context.setOffline(true);
      await reverse.press("Enter");
      await expect(summary).toContainText("Shuttle data could not be loaded");
      await expect(departure).toHaveCount(0);
    } finally {
      await context.setOffline(false);
    }
    await summary.getByRole("button", { name: "Reload" }).click();
    await expect(departure).toHaveText("21:25");
    await expect(summary).toContainText("~ marks an estimated time");
    await expectJourney(page, "西区", "东区");
    await expect(summary).toHaveAttribute("aria-busy", "false");
    await page.reload();
    await expect(departure).toHaveText("21:25");

    for (const side of ["From", "To"] as const) {
      await endpoint(page, side).click();
      const panel = page.getByRole("dialog", {
        name: new RegExp(`^${side}\\s`),
      });
      await expect(panel).toBeVisible();
      await expect
        .poll(() =>
          panel.evaluate((element) => {
            const { left, right } = element.getBoundingClientRect();
            return Math.min(left, document.documentElement.clientWidth - right);
          }),
        )
        .toBeGreaterThanOrEqual(16);
      await page.keyboard.press("Escape");
    }
    await chooseCampus(page, "From", "太湖路园区");
    await expectJourney(page, "太湖路园区", "东区");
    await expect(departure).toHaveText("21:30");
    await showSchedule(page);
    const edit = page.getByRole("button", { name: scheduleTitle });
    await edit.press("Enter");
    const dialog = page.getByRole("dialog", { name: scheduleTitle });
    const departed = dialog.getByRole("switch", {
      name: "Show departed trips",
    });
    await departed.click();
    await expect(departed).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(edit).toBeFocused();
    await edit.click();
    await expect(departed).toBeChecked();
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe("shuttle preferences", () => {
  const api = "/api/workspace/bus-preferences";

  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+08:00"));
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
  });

  test("only setting a default changes the signed-in commute", async ({
    page,
  }) => {
    const original = await (await page.request.get(api)).json();
    const initial = {
      preferredOriginCampusId: 1,
      preferredDestinationCampusId: 6,
      showDepartedTrips: false,
    };
    try {
      await expect(await page.request.post(api, { data: initial })).toBeOK();
      await page.goto("/catalog/bus");
      await expectJourney(page, "东区", "高新");
      await page.getByRole("button", { name: "Reverse" }).click();
      await expectJourney(page, "高新", "东区");
      await showSchedule(page);
      await page.getByRole("button", { name: "Apply filters" }).click();
      expect((await (await page.request.get(api)).json()).preference).toEqual(
        initial,
      );
      const save = page.waitForResponse(
        (response) =>
          response.url().endsWith(api) &&
          response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Set as default" }).click();
      expect((await save).status()).toBe(200);
      await page.goto("/catalog/bus");
      await expectJourney(page, "高新", "东区");
    } finally {
      await expect(
        await page.request.post(api, { data: original.preference }),
      ).toBeOK();
    }
  });

  test("retry saves the applied journey without committing a newer draft", async ({
    page,
    context,
  }) => {
    const original = await page.request.get(api);
    await expect(original).toBeOK();
    const initial = {
      preferredOriginCampusId: 1,
      preferredDestinationCampusId: 2,
      showDepartedTrips: true,
    };
    try {
      await expect(await page.request.post(api, { data: initial })).toBeOK();
      await page.goto("/catalog/bus");
      await showSchedule(page);
      const edit = page.getByRole("button", { name: scheduleTitle });
      const departed = page.getByRole("switch", {
        name: "Show departed trips",
      });
      const apply = page.getByRole("button", { name: "Apply filters" });
      const alert = page.getByRole("main").getByRole("alert");
      await edit.click();
      await expect(departed).toBeChecked();
      await departed.click();
      await page.keyboard.press("Escape");
      await expect(departed).toBeHidden();

      await context.setOffline(true);
      await apply.click();
      await expect(alert).toContainText(
        "Route applied. Couldn’t confirm the save.",
      );
      const retry = alert.getByRole("button", { name: "Retry save" });
      await expect(retry).toBeInViewport({ ratio: 1 });
      await context.setOffline(false);
      expect((await (await page.request.get(api)).json()).preference).toEqual(
        initial,
      );

      await edit.click();
      await expect(departed).not.toBeChecked();
      await departed.click();
      await page.keyboard.press("Escape");
      await expect(departed).toBeHidden();
      const saved = page.waitForResponse("**/api/workspace/bus-preferences");
      await retry.press("Enter");
      expect((await saved).status()).toBe(200);
      await expect(alert).toHaveCount(0);
      await expect(apply).toBeFocused();
      expect((await (await page.request.get(api)).json()).preference).toEqual({
        ...initial,
        showDepartedTrips: false,
      });
      await edit.click();
      await expect(departed).toBeChecked();
    } finally {
      await context.setOffline(false);
      await expect(
        await page.request.post(api, {
          data: (await original.json()).preference,
        }),
      ).toBeOK();
    }
  });

  test("a stale planner cannot write to a different account", async ({
    page,
    context,
  }) => {
    const hydrated = page.waitForResponse("**/api/workspace/bus-preferences");
    await page.goto("/catalog/bus");
    const loaded = await hydrated;
    expect(loaded.status()).toBe(200);
    const viewer = loaded.request().headers()["x-life-expected-viewer"];
    expect(viewer).toBeTruthy();
    await showSchedule(page);
    await page.getByRole("button", { name: scheduleTitle }).click();
    const departed = page.getByRole("switch", { name: "Show departed trips" });
    await departed.click();
    await page.keyboard.press("Escape");
    await expect(departed).toBeHidden();

    await context.clearCookies();
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const original = await page.request.get(api);
    await expect(original).toBeOK();
    const staleRead = await page.request.get(api, {
      headers: { "x-life-expected-viewer": viewer },
    });
    expect(staleRead.status()).toBe(409);
    const save = page.waitForResponse("**/api/workspace/bus-preferences");
    await page.getByRole("button", { name: "Apply filters" }).click();
    expect((await save).status()).toBe(409);
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText(
      "Your session changed. Reload before saving.",
    );
    expect(await (await page.request.get(api)).json()).toEqual(
      await original.json(),
    );

    const current = page.waitForResponse("**/api/workspace/bus-preferences");
    await alert.getByRole("button", { name: "Reload" }).click();
    expect((await current).status()).toBe(200);
    await expect(alert).toHaveCount(0);
  });
});
