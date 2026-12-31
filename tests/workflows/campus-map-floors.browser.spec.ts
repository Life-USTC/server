import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  if (!baseURL) throw new Error("Missing Playwright base URL");
  await context.addCookies([
    { name: "NEXT_LOCALE", value: "en-us", url: baseURL },
  ]);
});

test("the English teaching floor shows cited facilities in dark mode and keeps classroom navigation", async ({
  page,
}) => {
  const previews: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/atlas/sites/"))
      previews.push(request.url());
  });
  await page.emulateMedia({ colorScheme: "dark" });
  const supportsWebGL = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2", {
      powerPreference: "low-power",
    });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  });
  const floors = "**/atlas/indoor/*.json";
  const models = "**/atlas/models/*.bin";
  const floorRelease = Promise.withResolvers<void>();
  const modelRelease = Promise.withResolvers<void>();
  await page.route(
    floors,
    async (route) => {
      await floorRelease.promise;
      await route.continue();
    },
    { times: 1 },
  );
  await page.route(models, async (route) => {
    await modelRelease.promise;
    await route.continue();
  });

  const theme = page.locator("html");
  const map = page.getByRole("application", { name: /^Campus map/ });
  const scene = map.locator("#scene");
  const floor = map.locator("#floor-view");
  const room = map.locator("#room-layer .current");
  try {
    // Let WebGL finish drawing the campus while the floor plan is on hold.
    await Promise.all([
      page.waitForRequest(floors),
      page.goto("/campus/map?room=5101&date=2026-12-23"),
    ]);
    await expect(theme).toHaveAttribute("data-theme", "dark");
    await expect(map).toHaveAttribute("data-mode", supportsWebGL ? "3d" : "2d");
    await expect(scene).toBeHidden();
    if (supportsWebGL) {
      modelRelease.resolve();
      await expect(scene).toBeVisible();
    } else {
      await expect(map.locator("#paper")).toBeVisible();
    }
  } finally {
    floorRelease.resolve();
    modelRelease.resolve();
  }
  await expect(page.locator("#content")).toContainText(
    "Fifth Teaching Building",
  );
  await expect(floor).toHaveAttribute("data-level", "1");
  await expect(room).toHaveAccessibleName("5101");
  const first = map.locator('#room-layer [data-level="1"]');
  await expect(first.getByRole("img", { name: "Elevator" })).toHaveCount(1);
  await expect(first.getByRole("img", { name: "Entrance" })).toHaveCount(3);
  await expect(first.getByRole("img", { name: "Stairs" })).toHaveCount(4);
  if (supportsWebGL) {
    await floor.getByRole("button", { name: "Top-down view" }).click();
    await floor.getByRole("button", { name: "3D floor view" }).click();
    await expect(room).toHaveAccessibleName("5101");
  }
  await floor.getByRole("button", { name: "Fit floor" }).click();
  await expect(page).toHaveURL(/[?&]room=5101(?:&|$)/);

  const darkMap = await map.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  const floorStack = floor.locator(".floor-stack");
  const darkFloor = await floorStack.evaluate(
    (node) => getComputedStyle(node).backgroundColor,
  );
  await page.emulateMedia({ colorScheme: "light" });
  await expect(theme).toHaveAttribute("data-theme", "light");
  await expect(map).not.toHaveCSS("background-color", darkMap);
  await expect(floorStack).not.toHaveCSS("background-color", darkFloor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(map).toHaveCSS("background-color", darkMap);

  await floor.getByRole("button", { name: "Floor information" }).click();
  const details = map.getByRole("dialog", { name: /floor information/i });
  await expect(details).toBeVisible();
  await expect(details).toContainText(/elevator/i);
  await expect(details.getByRole("link").first()).toHaveAttribute(
    "href",
    /^https:\/\/[^/]+\.ustc\.edu\.cn\//,
  );
  await details.getByRole("button", { name: "Close", exact: true }).click();
  await expect(details).toBeHidden();

  await floor
    .getByRole("button", { name: "View floor 2", exact: true })
    .click();
  await expect(floor).toHaveAttribute("data-level", "2");
  await expect(room).toHaveCount(0);
  const upstairs = map
    .locator("#room-layer")
    .getByRole("button", { name: "5201", exact: true });
  await upstairs.locator("polygon").click();
  await expect(room).toHaveAccessibleName("5201");
  await expect(page).toHaveURL(/[?&]room=5201(?:&|$)/);
  await page.goBack();
  await expect(floor).toHaveAttribute("data-level", "2");
  await expect(room).toHaveCount(0);
  expect(previews).toEqual([]);

  await floor.getByRole("button", { name: "Back to building" }).click();
  await expect(floor).toBeHidden();
  await expect(page.locator("#content")).toContainText(
    "Fifth Teaching Building",
  );
  if (supportsWebGL)
    await expect.poll(() => previews.length).toBeGreaterThan(0);
});

test("English map search opens the teaching building and keeps its location in Chinese", async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto("/campus/map?campus=east&mode=2d");
  const atlas = page.locator("#atlas");
  const search = atlas.getByRole("searchbox", {
    name: "Search classrooms, places, organizations, or events",
  });
  await search.fill("First Teaching Building");
  await atlas
    .getByRole("button", { name: "View First Teaching Building", exact: true })
    .click();
  await expect(page).toHaveURL(/[?&]place=[^&]+/);
  const url = page.url();
  await expect(atlas.locator("#content")).toContainText(
    "First Teaching Building",
  );

  if (!baseURL) throw new Error("Missing Playwright base URL");
  await context.addCookies([
    { name: "NEXT_LOCALE", value: "zh-cn", url: baseURL },
  ]);
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(
    atlas.getByRole("application", { name: /^校园地图/ }),
  ).toHaveAttribute("data-focus", "w265575551");
  await expect(atlas.locator("#content")).toContainText("第一教学楼");

  // The same English query also finds Swan Lake East. Enter picks the exact
  // station even when both results are displayed in Chinese.
  const chineseSearch = atlas.getByRole("searchbox");
  await chineseSearch.fill("Swan Lake");
  await chineseSearch.press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("station") === "天鹅湖",
  );
});

test("panning an open floor keeps its room label under the pointer and preserves the selection", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/campus/map?room=3A303&date=2026-12-23");
  const map = page.locator("#mapview");
  const room = map.locator("#room-layer .current text");
  await expect(room).toHaveText("3A303");
  if ((await map.getAttribute("data-mode")) === "3d") {
    await expect(map.locator("#scene")).toBeVisible();
  }
  const center = () =>
    room.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
  const start = await center();
  const url = page.url();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    for (const dx of [-24, -137, 31]) {
      await page.mouse.move(start.x + dx, start.y + 18);
      await expect
        .poll(async () => {
          const point = await center();
          return Math.hypot(point.x - start.x - dx, point.y - start.y - 18);
        })
        .toBeLessThan(2);
    }
  } finally {
    await page.mouse.up();
  }
  await expect(room).toHaveText("3A303");
  await expect(page).toHaveURL(url);
  await map.getByRole("button", { name: "Fit floor" }).click();
  await expect(room).toBeInViewport();
});
