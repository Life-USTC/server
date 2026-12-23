import { expect, test } from "@playwright/test";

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
  await page.goto("/campus/map?from=1&to=6&date=2026-12-23&time=10:51");
  await expect(page.locator("#atlas")).toContainText("先研院");
  await page.goto("/campus/map?tab=network&station=南七里&line=6号线");
  await expect(page.locator("#atlas")).toContainText("南七里");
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
