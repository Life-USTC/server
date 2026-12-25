import { expect, test } from "@playwright/test";

const timetable = {
  dates: { "2026-12-23": [0, "winter", "normal"] },
  patterns: [["11", "22"]],
  routes: { 1: [1, 2, 6] },
  trips: {
    11: { route: 1, times: ["09:00", "09:15", "09:45"], table: "a" },
    22: { route: 1, times: ["15:00", "15:15", "15:45"], table: "a" },
  },
  meta: { a: { name: "测试" } },
};
const tripUrl =
  "/campus/map?mode=2d&date=2026-12-23&time=08:00&from=1&to=6&trip=22&stop=1&panel=schedule";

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
    await route.fulfill({ json: timetable });
  });

  await page.goto(tripUrl);
  await seen;
  expect(requests).toBe(2);
  const dialog = page.getByRole("dialog", { name: "校车时刻表" });
  await expect(dialog.getByText("正在加载校车时刻表…")).toBeVisible();
  await expect(page.locator("#content")).not.toContainText("当天无直达班车");
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "no");
  const historyLength = await page.evaluate(() => history.length);
  const requestedUrl = page.url();

  release();
  await expect(page.locator("#mapview")).toHaveAttribute("data-campus", "west");
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "yes");
  await expect(
    dialog.getByRole("button", { name: "选择 15:00 班车" }),
  ).toHaveClass(/\bon\b/);
  await expect
    .poll(() => page.evaluate(() => history.length))
    .toBe(historyLength);
  expect(page.url()).toBe(requestedUrl);
});

test("a failed timetable can be retried from the open schedule and report a successful empty result", async ({
  page,
}) => {
  let releaseRetry!: () => void;
  const retry = new Promise<void>((resolve) => (releaseRetry = resolve));
  let requests = 0;
  await page.route("**/campus/map/transit", async (route) => {
    if (++requests <= 3) {
      await route.fulfill({ status: 503 });
      return;
    }
    await retry;
    await route.fulfill({ json: { ...timetable, patterns: [[]] } });
  });

  await page.goto(tripUrl);
  const dialog = page.getByRole("dialog", { name: "校车时刻表" });
  const content = page.locator("#content");
  const action = dialog.getByRole("button", { name: "重试加载校车时刻表" });
  await expect(action).toBeVisible();
  expect(requests).toBe(3);
  await expect(content).toContainText("校车时刻表加载失败");
  await expect(dialog).not.toContainText("当前快照无此日期");
  await expect(content).not.toContainText("当天无直达班车");

  await action.click();
  await expect(dialog.getByText("正在加载校车时刻表…")).toBeVisible();
  releaseRetry();
  await expect(dialog.getByText("所选方向未列直达班车")).toBeVisible();
  await expect(content).toContainText("当天无直达班车");
  await expect(action).toHaveCount(0);
  expect(requests).toBe(4);
});

test("a delayed timetable respects a newer direction in the schedule", async ({
  page,
}) => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/campus/map/transit", async (route) => {
    await delayed;
    await route.fulfill({ json: timetable });
  });

  await page.goto(tripUrl);
  const dialog = page.getByRole("dialog", { name: "校车时刻表" });
  await dialog.getByRole("button", { name: "交换出发和到达站" }).click();
  const departure = dialog.getByRole("combobox", { name: "出发校车站" });
  await expect(departure).toHaveValue("6");
  const latestUrl = page.url();
  const historyLength = await page.evaluate(() => history.length);

  release();
  await expect(dialog.getByText("所选方向未列直达班车")).toBeVisible();
  await expect(departure).toHaveValue("6");
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "no");
  expect(page.url()).toBe(latestUrl);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
});

test("going Back to a pending shuttle stop restores it and keeps the forward entry", async ({
  page,
}) => {
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/campus/map/transit", async (route) => {
    await delayed;
    await route.fulfill({ json: timetable });
  });

  await page.goto(tripUrl);
  const dialog = page.getByRole("dialog", { name: "校车时刻表" });
  const directory = page.getByRole("heading", { name: "当日乘车点" });
  await dialog.getByRole("button", { name: "按校区看当日乘车点" }).click();
  await expect(directory).toBeVisible();
  await expect(page.locator("#content")).toContainText("正在加载校车时刻表…");
  const directoryUrl = page.url();

  await page.goBack();
  await expect(dialog.getByText("正在加载校车时刻表…")).toBeVisible();
  release();
  await expect(page.locator("#mapview")).toHaveAttribute("data-campus", "west");
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "yes");
  await page.goForward();
  await expect(directory).toBeVisible();
  expect(page.url()).toBe(directoryUrl);
});

test("lite mode survives map URL updates and reloads", async ({ page }) => {
  await page.goto("/campus/map/lite?mode=2d&room=3A103");
  await page.locator("#floor-view").locator('[data-v="3"]').click();
  expect(new URL(page.url()).searchParams.get("mode")).toBe("2d");
  await page.reload();
  await expect(page.locator("#floor-view")).toHaveAttribute("data-level", "3");
  await expect(page.locator("#mapview")).toHaveAttribute("data-mode", "2d");
});

test("an unknown stop is removed without closing the schedule or changing the trip", async ({
  page,
}) => {
  await page.route("**/campus/map/transit", (route) =>
    route.fulfill({ json: timetable }),
  );
  await page.goto(tripUrl.replace("stop=1", "stop=99"));
  await expect(page).not.toHaveURL(/stop=/);
  expect(new URL(page.url()).searchParams.get("trip")).toBe("22");
  await expect(page.getByRole("dialog", { name: "校车时刻表" })).toBeVisible();
  await expect(page.locator("#atlas")).toHaveAttribute("data-stop", "no");
});
