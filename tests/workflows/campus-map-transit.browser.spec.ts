import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("shuttle drop-off points appear on the trip map", async ({ page }) => {
  await page.route("**/campus/map/transit", (route) =>
    route.fulfill({
      json: {
        dates: { "2026-12-23": [0, "winter", "normal"] },
        patterns: [["11"]],
        routes: { 1: [2, 1] },
        trips: { 11: { route: 1, times: ["09:00", "09:15"], table: "a" } },
        meta: { a: { name: "测试" } },
      },
    }),
  );
  const map = "/campus/map?mode=2d&date=2026-12-23&time=08:00";
  await page.goto(`${map}&campus=east`);
  await expect(page.locator("#mapview")).toHaveAttribute("data-campus", "east");
  await expect(page.locator('#labels [data-v="east.alight"]')).toBeHidden();
  await page.goto(`${map}&from=2&to=1&trip=11`);
  await expect(page.locator("#mapview")).toHaveAttribute(
    "data-route",
    "overlay",
  );
  await expect(
    page.locator('#ride-layer [data-do="bus-location"]').filter({
      hasText: "华罗庚像西侧下客点",
    }),
  ).toBeVisible();
});

test("opposite roadside platforms are distinct bus stops", async ({
  page,
  isMobile,
}) => {
  await page.goto("/campus/map?mode=2d&q=%E5%A2%A9%E5%A1%98");
  const pins = page.locator("#campus-labels");
  await expect(pins.locator('[data-v="n5022297424"]')).toBeVisible();
  await expect(pins.locator('[data-v="n5022297610"]')).toBeVisible();

  if (!isMobile) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(
      "/campus/map?mode=2d&date=2026-12-23&time=10:51&scope=rail-south",
    );
    const labels = page.locator("#labels");
    await expect(labels.locator('[data-v="n4895368032"]')).toBeVisible();
    await expect(labels.locator('[data-v="n4895368083"]')).toBeVisible();
  }
});

for (const campus of ["high", "iat"]) {
  test(`nearby metro labels frame both stations from ${campus}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = CanvasRenderingContext2D.prototype.fillText;
      const labels = new Set<string>();
      Object.assign(window, { metroLabels: labels });
      CanvasRenderingContext2D.prototype.fillText = function (
        ...args: Parameters<typeof original>
      ) {
        if (this.canvas.classList.contains("city-transport"))
          labels.add(args[0]);
        return original.apply(this, args);
      };
    });
    await page.goto(`/campus/map?mode=2d&scope=rail-${campus}`);
    await expect(page.locator("#mapview")).toHaveAttribute(
      "data-scope",
      `rail-${campus}`,
    );
    await expect
      .poll(() =>
        page.evaluate(() => [
          ...((window as Window & { metroLabels?: Set<string> }).metroLabels ??
            []),
        ]),
      )
      .toEqual(expect.arrayContaining(["科大先研院", "复兴集"]));
  });
}
