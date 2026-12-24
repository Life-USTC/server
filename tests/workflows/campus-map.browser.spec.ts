import { expect, test } from "@playwright/test";

test("an event opens its own location and AED stays in the current campus", async ({
  page,
}) => {
  await page.goto("/catalog/young-events/dev-scenario-young-event");
  await page
    .locator('main a[href="/campus/map?place=east.library"]')
    .first()
    .click();
  await expect(page.locator("#atlas")).toContainText("东区图书馆");
  const aed = page.locator("#aed-tool");
  await aed.click();
  await expect(aed).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/place=east.library/);
});
test("map uses the campus directory and keeps classroom state in history", async ({
  page,
  isMobile,
}) => {
  const plans: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/atlas/indoor")) plans.push(path);
  });
  await page.goto("/campus/map?room=3A103&via=organizer-123");
  if (!isMobile)
    await expect(
      page.locator('a[href="/campus"]:visible').first(),
    ).toBeVisible();
  const floor = page.locator("#floor-view");
  await expect(floor).toHaveAttribute("data-level", "1");
  await expect(page.locator("#room-layer .current")).toHaveAttribute(
    "data-v",
    "3A103",
  );
  await floor.locator('[data-v="3"]').click();
  await expect(floor).toHaveAttribute("data-level", "3");
  await page.goBack();
  await expect(floor).toHaveAttribute("data-level", "1");
  await page.goto("/campus/map/lite?room=G2B503");
  await expect(page.locator("#atlas")).toContainText("G2-B503");
  await expect(floor).toHaveAttribute("data-level", "5");
  await expect(page.locator("#scene")).toBeHidden();
  await expect(page.locator("#room-layer .current")).toHaveAttribute(
    "data-v",
    "G2-B503",
  );
  expect(plans).toEqual([
    "/atlas/indoor/w260224955.json",
    "/atlas/indoor/w1435377495.json",
  ]);
});
test("a dated shuttle and a metro station open directly", async ({ page }) => {
  await page.goto(
    "/campus/map?tab=bus&panel=schedule&from=1&to=6&date=2026-12-23&time=10:51",
  );
  await expect(page.locator("#atlas")).toContainText("先研院");
  await expect(
    page.locator('a[href*="/catalog/bus?"]').first(),
  ).toHaveAttribute(
    "href",
    /\/catalog\/bus\?from=1&to=6&view=timetable&date=2026-12-23$/,
  );
  await page.goto("/campus/map?tab=network&station=南七里&line=6号线");
  await expect(page.locator("#atlas")).toContainText("南七里");
});

test("the map only requests related content after a search or selection", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname === "/campus/map/records")
      requests.push(req.url());
  });
  await page.goto("/campus/map/lite?campus=east&date=2026-12-23");
  await expect(page.locator("#when svg")).toBeAttached();
  expect(requests).toHaveLength(0);
  const response = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/campus/map/records",
  );
  await page.locator("#search").fill("第二课堂示例活动");
  const records = await response;
  expect(records.ok()).toBeTruthy();
  const result = page.locator(
    '#content [data-do="event"][data-v="dev-scenario-young-event"]',
  );
  await expect(result).toContainText("第二课堂示例活动");
  await result.click();
  await expect(page).toHaveURL(
    /\/catalog\/young-events\/dev-scenario-young-event$/,
  );
  expect(requests).toHaveLength(1);
});

test("campus overview skips models, motion tiles and room geometry", async ({
  page,
}) => {
  const assets: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/atlas\/(models|sites|indoor)/.test(path)) assets.push(path);
  });
  await page.goto("/campus/map");
  await expect(page.locator("#mapview")).toHaveAttribute(
    "data-visible",
    /east/,
  );
  await expect(page.locator("#paper")).toBeVisible();
  expect(assets).toEqual([]);
});

test("retry and paginate the current map search", async ({ page }) => {
  const offsets: (string | null)[] = [];
  await page.route("**/campus/map/records?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    offsets.push(params.get("offset"));
    if (offsets.length === 1) return route.fulfill({ status: 503 });
    await route.fulfill({
      json: {
        relations: { events: {}, organizations: {} },
        reading: {},
        next: offsets.length === 2 ? 40 : null,
      },
    });
  });
  await page.goto("/campus/map/lite?campus=east");
  await expect(page.locator("#when svg")).toBeAttached();
  await page.locator("#search").fill("示例活动");
  await page.getByText("重试加载相关内容").click();
  const more = page.getByText("加载更多相关内容");
  await more.click();
  await expect(more).toHaveCount(0);
  expect(offsets).toEqual([null, null, "40"]);
});
