import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("Gaoxin feeders appear among dated bus route choices with published service hours", async ({
  page,
}) => {
  await page.goto("/catalog/bus?view=routes&date=2026-12-23");
  const directory = page.locator("[data-bus-route-directory]");
  await expect(directory.locator('[data-bus-route="复兴集"]')).toContainText(
    "07:00–19:00",
  );
  await directory.locator('[data-bus-route="科大先研院"]').click();
  const route = page.locator("[data-bus-route-timetable]");
  await expect(route.locator("time")).toHaveText(["07:00", "22:30"]);
  await expect(route.locator('a[href*="feeder="]')).toHaveAttribute(
    "href",
    /place=high\.inside/,
  );
  await page.goto("/catalog/bus?from=6&date=2026-12-23");
  const destination = page.locator('[data-bus-destination="复兴集"]');
  await expect(destination).toContainText(
    /高新南门校车站|Board at Gaoxin South Gate/,
  );
  await destination.click();
  await expect(route.locator('a[href*="feeder="]')).toHaveAttribute(
    "href",
    /place=high\.inside/,
  );
  await page.goto("/catalog/bus?view=origins&date=2026-12-23");
  await page.locator('[data-bus-origin="复兴集"]').click();
  await expect(route.locator("time")).toHaveText(["07:00", "19:00"]);
  await expect(route.locator('a[href*="feeder="]')).toHaveAttribute(
    "href",
    /place=high\.fuxingji/,
  );
});

test("the map bus origin chooser opens the shuttle at the metro boarding point", async ({
  page,
}) => {
  await page.goto(
    "/campus/map/lite?tab=bus&panel=schedule&from=6&to=1&date=2026-12-23",
  );
  await page.locator("#from").selectOption("科大先研院");
  await expect(page).toHaveURL(/place=iat\.chuangxin/);
  await expect(page.locator(".feeder-stops .boarding")).toContainText(
    "高新区管委会",
  );
  await expect(page.locator("#atlas")).toContainText("07:00–22:30");
});
