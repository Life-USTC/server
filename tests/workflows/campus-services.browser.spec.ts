import { expect, test } from "@playwright/test";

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
    ).toHaveCount(name === "午间音乐会" ? 0 : 1);
    if (name === "校园摄影") {
      await expect(
        main
          .getByRole("definition")
          .filter({ hasText: /Dec 1, 2026 16:00.*Dec 10, 2026 20:00/ }),
      ).toBeVisible();
    }
    await page.goBack();
  }
});

test("the desktop shuttle board shows each reachable destination and its routes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-25T06:00:00+08:00"));
  await page.goto("/catalog/bus");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { name: "Where are you leaving from?" }),
  ).toBeVisible();
  await main.getByRole("button", { name: "东区", exact: true }).click();

  const origin = main.locator("[data-bus-origin-switch]");
  await expect(origin).toHaveText(/Departure stop.*东区/);
  await expect(
    main.getByRole("button", { name: "All route timetables" }),
  ).toHaveCount(0);
  const destinations = main.locator("[data-bus-destination]");
  await expect(destinations).toHaveCount(7);

  const journey = main.locator("[data-bus-journey]");
  const west = main.locator('[data-bus-destination="2"]');
  await expect(west).toContainText("06:50");
  await expect(west).toContainText("07:00");
  await expect(west).not.toContainText("07:40");
  await west.click();
  await expect(
    journey.getByRole("heading", { name: /东区.*西区/ }),
  ).toBeVisible();
  await expect(west).toBeVisible();
  const [left, right] = await Promise.all([
    west.boundingBox(),
    journey.boundingBox(),
  ]);
  expect(left && right && left.x + left.width <= right.x).toBe(true);
  const nextTrip = journey.getByRole("button", { name: /06:50.*07:00/ });
  await expect(nextTrip).toBeVisible();

  const destinationList = main.getByRole("region", {
    name: "Destinations",
    exact: true,
  });
  for (const { header, row, columns, edge } of [
    {
      header: destinationList,
      row: west,
      columns: ["Next departure", "Arrives"],
      edge: "right",
    },
    {
      header: journey,
      row: nextTrip,
      columns: ["Departs", "Arrives"],
      edge: "left",
    },
  ] as const) {
    for (const [column, value] of columns.map(
      (text, index) => [text, ["06:50", "07:00"][index]] as const,
    )) {
      const positions = await header
        .getByText(column, { exact: true })
        .or(row.getByText(value, { exact: true }))
        .evaluateAll(
          (elements, side) =>
            elements.map((element) => {
              const text = document.createRange();
              text.selectNodeContents(element);
              return text.getBoundingClientRect()[side];
            }),
          edge,
        );
      expect(positions).toHaveLength(2);
      expect(Math.abs(positions[0] - positions[1])).toBeLessThanOrEqual(1);
    }
  }

  const tripId = await nextTrip.getAttribute("data-bus-trip");
  expect(tripId).toBeTruthy();
  await nextTrip.click();
  const route = main.locator("[data-bus-route-timetable]");
  await expect(
    route.locator(`[data-bus-timetable-trip="${tripId}"]`),
  ).toBeVisible();
  await route.locator("[data-bus-back]").click();

  for (const [id, name, routes] of [
    [2, "西区", [1, 8]],
    [3, "北区", [1]],
    [4, "南区", [3]],
    [5, "先研院", [8]],
    [6, "高新", [8]],
    [7, "太湖路园区", [14]],
    [8, "国金院", [16]],
  ] as const) {
    await main.locator(`[data-bus-destination="${id}"]`).click();
    await expect(
      journey.getByRole("heading", { name: new RegExp(`东区.*${name}`) }),
    ).toBeVisible();
    for (const route of routes)
      await expect(
        journey.locator(`[data-bus-route="${route}"]`),
      ).toBeVisible();
  }

  await expect(page).toHaveURL("/catalog/bus?from=1&to=8");
  await page.reload();
  await expect(
    journey.getByRole("heading", { name: /东区.*国金院/ }),
  ).toBeVisible();
});

test("phone destination and route details push one page and go back to their source", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.clock.setFixedTime(new Date("2026-12-25T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=2");
  const main = page.getByRole("main");
  const origin = main.locator("[data-bus-origin-switch]");
  const east = main.locator('[data-bus-destination="1"]');
  const journey = main.locator("[data-bus-journey]");
  await expect(origin.locator("img")).toHaveAttribute(
    "src",
    "/atlas/sites/west.webp",
  );
  await expect(east).toBeVisible();
  await expect(journey).not.toBeVisible();
  await east.click();
  await expect(east).not.toBeVisible();
  await expect(
    journey.getByRole("heading", { name: /西区.*东区/ }),
  ).toBeVisible();
  await expect(page).toHaveURL("/catalog/bus?from=2&to=1");

  await journey.locator('[data-bus-route="7"]').click();
  const timetable = main.locator("[data-bus-route-timetable]");
  await expect(timetable.getByRole("columnheader")).toHaveText([
    "高新",
    "先研院",
    "西区",
    "东区",
  ]);
  await expect(east).not.toBeVisible();
  await page.goBack();
  await expect(journey).toBeVisible();
  await main.locator("[data-bus-back]:visible").click();
  await expect(east).toBeVisible();
  await expect(journey).not.toBeVisible();
  await expect(page).toHaveURL("/catalog/bus?from=2");

  await origin.click();
  await expect(
    main.getByRole("button", { name: "太湖路园区", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("the all-lines timetable opens ordered stop times for a route", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-25T06:00:00+08:00"));
  await page.goto("/catalog/bus");
  const main = page.getByRole("main");
  await main
    .getByRole("button", { name: "All route timetables", exact: true })
    .click();
  const directory = main.locator("[data-bus-route-directory]");
  await expect(
    directory.getByRole("heading", { name: "All route timetables" }),
  ).toBeVisible();
  await expect(directory.locator('[data-bus-route="15"]')).toBeVisible();
  await expect(directory.locator('[data-bus-route="16"]')).toBeVisible();
  await directory.locator('[data-bus-route="1"]').click();

  const timetable = main.locator("[data-bus-route-timetable]");
  await expect(timetable.getByRole("columnheader")).toHaveText([
    "东区",
    "北区",
    "西区",
  ]);
  const trip = timetable.getByRole("row").filter({
    has: page.getByRole("cell", { name: "07:30", exact: true }),
  });
  await expect(trip.getByRole("cell")).toHaveText([
    "07:30",
    "~07:35",
    "~07:40",
  ]);
  for (const index of [0, 1, 2]) {
    await expect(timetable.getByRole("columnheader").nth(index)).toHaveCSS(
      "text-align",
      "center",
    );
    await expect(trip.getByRole("cell").nth(index)).toHaveCSS(
      "text-align",
      "center",
    );
  }
  await page.reload();
  await expect(timetable.getByRole("columnheader")).toHaveText([
    "东区",
    "北区",
    "西区",
  ]);
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(
    timetable.getByRole("cell", { name: "09:20", exact: true }),
  ).toHaveCount(0);
  await main.locator("[data-bus-back]:visible").click();
  await expect(
    directory.getByRole("heading", { name: "All route timetables" }),
  ).toBeVisible();
  await expect(directory.locator('[data-bus-route="15"]')).toHaveCount(0);
});

test("the last Friday shuttle is available among departed trips and Saturday opens its own timetable", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-11T23:59:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2");
  const journey = page.locator("[data-bus-journey]");
  await expect(journey).toBeVisible();
  await expect(journey).not.toContainText("22:10");
  await journey.locator("[data-bus-earlier]").click();
  await expect(journey).toContainText("22:10");
  await expect(journey).toContainText("~22:20");

  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Next day", exact: true }).click();
    await expect(
      page.getByText("Shuttle data could not be loaded. Please try again."),
    ).toBeVisible();
    await expect(journey).not.toBeVisible();
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(journey).toContainText("06:50");
  await expect(journey).not.toContainText("22:10");
  await expect(journey.locator("[data-bus-earlier]")).toHaveCount(0);
});

test("the guest usual journey survives other journeys and invalid links", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-15T11:00:00+08:00"));
  const journey = page.locator("[data-bus-journey]");
  await page.goto("/catalog/bus?from=7&to=1");
  await journey.locator("[data-bus-save]").click();
  await page.goto("/catalog/bus?from=1&to=6");
  await expect(
    journey.getByRole("heading", { name: /东区.*高新/ }),
  ).toBeVisible();
  await page.goto("/catalog/bus");
  await expect(
    journey.getByRole("heading", { name: /太湖路园区.*东区/ }),
  ).toBeVisible();
  await page.goto("/catalog/bus?from=99999&to=6");
  await expect(
    journey.getByRole("heading", { name: /太湖路园区.*东区/ }),
  ).toBeVisible();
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

  test("sign-in restores the account journey and only saving changes it", async ({
    page,
  }) => {
    const original = await (await page.request.get(api)).json();
    const initial = {
      preferredOriginCampusId: 1,
      preferredDestinationCampusId: 6,
      showDepartedTrips: true,
    };
    const guest = { startCampusId: 1, endCampusId: 2 };
    await page.addInitScript((selection) => {
      localStorage.setItem(
        "life-ustc:recent-bus-route:v1",
        JSON.stringify(selection),
      );
    }, guest);
    try {
      await expect(await page.request.post(api, { data: initial })).toBeOK();
      const journey = page.locator("[data-bus-journey]");
      await page.goto("/catalog/bus");
      await expect(
        journey.getByRole("heading", { name: /东区.*高新/ }),
      ).toBeVisible();

      await page.goto("/catalog/bus?from=6&to=1");
      await expect(
        journey.getByRole("heading", { name: /高新.*东区/ }),
      ).toBeVisible();
      const date = page.getByRole("button", { name: "Next day", exact: true });
      await date.click();
      expect((await (await page.request.get(api)).json()).preference).toEqual(
        initial,
      );

      const save = page.waitForResponse(
        (response) =>
          response.url().endsWith(api) &&
          response.request().method() === "POST",
      );
      await journey.locator("[data-bus-save]").click();
      expect((await save).status()).toBe(200);
      expect((await (await page.request.get(api)).json()).preference).toEqual({
        ...initial,
        preferredOriginCampusId: 6,
        preferredDestinationCampusId: 1,
      });
      expect(
        await page.evaluate(() =>
          JSON.parse(
            localStorage.getItem("life-ustc:recent-bus-route:v1") ?? "null",
          ),
        ),
      ).toEqual(guest);
      await page.goto("/catalog/bus");
      await expect(
        journey.getByRole("heading", { name: /高新.*东区/ }),
      ).toBeVisible();
    } finally {
      await expect(
        await page.request.post(api, { data: original.preference }),
      ).toBeOK();
    }
  });

  test("a failed save can retry the chosen journey while browsing another", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const original = await page.request.get(api);
    await expect(original).toBeOK();
    const initial = {
      preferredOriginCampusId: 1,
      preferredDestinationCampusId: 2,
      showDepartedTrips: true,
    };
    try {
      await expect(await page.request.post(api, { data: initial })).toBeOK();
      await page.goto("/catalog/bus?from=1&to=6");
      const save = page.locator("[data-bus-save]");
      const journey = page.locator("[data-bus-journey]");
      const alert = page.getByRole("main").getByRole("alert");
      await expect(save).toBeEnabled();

      await context.setOffline(true);
      try {
        await save.click();
        await expect(alert).toContainText("Couldn’t confirm the save.");
        await expect(
          journey.getByRole("heading", { name: /东区.*高新/ }),
        ).toBeVisible();
      } finally {
        await context.setOffline(false);
      }
      expect((await (await page.request.get(api)).json()).preference).toEqual(
        initial,
      );

      await page.locator('[data-bus-destination="2"]').click();
      await expect(
        journey.getByRole("heading", { name: /东区.*西区/ }),
      ).toBeVisible();
      const retry = alert.getByRole("button", { name: "Retry save" });
      const saved = page.waitForResponse(
        (response) =>
          response.url().endsWith(api) &&
          response.request().method() === "POST",
      );
      await retry.press("Enter");
      expect((await saved).status()).toBe(200);
      await expect(alert).toHaveCount(0);
      await expect(
        journey.getByRole("heading", { name: /东区.*西区/ }),
      ).toBeVisible();
      expect((await (await page.request.get(api)).json()).preference).toEqual({
        ...initial,
        preferredDestinationCampusId: 6,
      });
    } finally {
      await expect(
        await page.request.post(api, {
          data: (await original.json()).preference,
        }),
      ).toBeOK();
    }
  });

  test("an open shuttle board cannot save a journey for a different account", async ({
    page,
    context,
  }) => {
    const hydrated = page.waitForResponse(`**${api}`);
    await page.goto("/catalog/bus?from=1&to=6");
    const loaded = await hydrated;
    expect(loaded.status()).toBe(200);
    const viewer = loaded.request().headers()["x-life-expected-viewer"];
    expect(viewer).toBeTruthy();
    const save = page.locator("[data-bus-save]");
    await expect(save).toBeEnabled();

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
    const saved = page.waitForResponse(`**${api}`);
    await save.click();
    expect((await saved).status()).toBe(409);
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText(
      "Your session changed. Reload before saving.",
    );
    expect(await (await page.request.get(api)).json()).toEqual(
      await original.json(),
    );

    const current = page.waitForResponse(`**${api}`);
    await alert.getByRole("button", { name: "Reload" }).click();
    expect((await current).status()).toBe(200);
    await expect(alert).toHaveCount(0);
  });
});

test("Home shows saved departure campuses independently of the default journey", async ({
  page,
}) => {
  const routeKey = "life-ustc:recent-bus-route:v1";
  await page.goto("/catalog/bus?from=2");
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({ startCampusId: 1, endCampusId: 2 }),
      ),
    routeKey,
  );
  const toggle = page.locator("[data-bus-campus-save]");
  for (const id of [2, 1]) {
    await page.goto(`/catalog/bus?from=${id}`);
    await expect(toggle).toHaveAttribute("data-bus-campus-save", String(id));
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  }
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/_internal/home/campus-now?section=bus"))
      reads.push(request.url());
  });
  await page.goto("/");
  const origins = page.locator("[data-home-origin]");
  await expect(origins).toHaveCount(2);
  expect(reads).toHaveLength(1);
  await expect(origins.first()).toHaveAttribute("data-home-origin", "2");
  await expect(origins.last()).toHaveAttribute("data-home-origin", "1");
  for (const id of [2, 1]) {
    const origin = page.locator(`[data-home-origin="${id}"]`);
    await origin.locator(`a[href="/catalog/bus?from=${id}"]`).click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await page.goto("/");
  }
  await expect(origins).toHaveCount(1);
  await expect(origins.first()).toHaveAttribute("data-home-origin", "1");
  await expect
    .poll(() => page.evaluate((key) => localStorage.getItem(key), routeKey))
    .toBe(JSON.stringify({ startCampusId: 1, endCampusId: 2 }));
});

test("saved departure campuses stay with the current browser profile and viewer", async ({
  page,
}) => {
  const toggle = page.locator("[data-bus-campus-save]");
  await page.goto("/catalog/bus?from=2");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.goto("/catalog/bus?from=6");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  const origins = page.locator("[data-home-origin]");
  await expect(origins).toHaveAttribute("data-home-origin", "6");
  await page.context().clearCookies();
  await page.reload();
  await expect(origins).toHaveAttribute("data-home-origin", "2");
});
