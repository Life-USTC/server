import { expect, test } from "@playwright/test";

test("a delayed timetable restores the requested trip and stop without adding history", async ({
  page,
}) => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => (release = resolve));
  let requestSeen!: () => void;
  const seen = new Promise<void>((resolve) => (requestSeen = resolve));
  let requests = 0;
  await page.route("**/campus/map/transit", async (route) => {
    requests++;
    if (requests === 1) {
      await route.fulfill({ status: 503 });
      return;
    }

    requestSeen();
    await delayed;
    await route.fulfill({
      json: {
        dates: { "2026-12-23": [0, "winter", "normal"] },
        patterns: [["11", "22"]],
        routes: { 1: [1, 2, 6] },
        trips: {
          11: { route: 1, times: ["09:00", "09:15", "09:45"], table: "a" },
          22: { route: 1, times: ["15:00", "15:15", "15:45"], table: "a" },
        },
        meta: { a: { name: "测试" } },
      },
    });
  });

  await page.goto(
    "/campus/map?date=2026-12-23&time=08:00&from=1&to=6&trip=22&stop=1",
  );
  await seen;
  expect(requests).toBe(2);
  const historyLength = await page.evaluate(() => history.length);
  expect(new URL(page.url()).searchParams.get("trip")).toBe("22");
  expect(new URL(page.url()).searchParams.get("stop")).toBe("1");

  release();
  await expect(page.locator("#mapview")).toHaveAttribute("data-campus", "west");
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "yes");
  await expect
    .poll(() => page.evaluate(() => history.length))
    .toBe(historyLength);
  expect(new URL(page.url()).searchParams.get("trip")).toBe("22");
  expect(new URL(page.url()).searchParams.get("stop")).toBe("1");
});

test("lite mode survives map URL updates and reloads", async ({ page }) => {
  await page.goto("/campus/map/lite?mode=2d&room=3A103");
  await page.locator("#floor-view").locator('[data-v="3"]').click();
  expect(new URL(page.url()).searchParams.get("mode")).toBe("2d");
  await page.reload();
  await expect(page.locator("#floor-view")).toHaveAttribute("data-level", "3");
  await expect(page.locator("#mapview")).toHaveAttribute("data-mode", "2d");
});
