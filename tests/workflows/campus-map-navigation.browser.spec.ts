import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("the map date picker follows leap days and restores focus to the clock", async ({
  page,
}) => {
  await page.goto("/campus/map?mode=2d&campus=east&date=2028-02-28&time=10:51");
  const clock = page.getByRole("button", { name: /^日期与时间 / });
  await clock.click();
  const picker = page.getByRole("group", { name: "日期与时间" });
  const day = (date: string) =>
    picker.getByRole("button", { name: new RegExp(`^${date} `) });
  await expect(day("2028-02-28")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(day("2028-02-29")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(day("2028-03-01")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(clock).toBeFocused();
  await expect(clock).toHaveAccessibleName("日期与时间 2028-03-01 10:51");
  await page.reload();
  await expect(clock).toHaveAccessibleName("日期与时间 2028-03-01 10:51");
  await expect(page.getByRole("application")).toHaveAttribute(
    "data-campus",
    "east",
  );
});

test("an unknown place opens the campus map and announces the fallback", async ({
  page,
}) => {
  await page.goto("/campus/map?mode=2d&place=unlisted-place");
  await expect(
    page
      .getByText("没有找到这个地点，已显示校区地图。", { exact: true })
      .first(),
  ).toBeVisible();
  await expect(page.getByRole("application")).toHaveAttribute(
    "data-scope",
    "all",
  );
  await page.getByRole("button", { name: "筛选地点" }).click();
  await expect(
    page.getByRole("button", { name: "图书馆", exact: true }),
  ).toBeVisible();
});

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

test("a small wheel movement zooms the map and a larger one keeps the current campus", async ({
  page,
}) => {
  await page.goto("/campus/map?campus=east&mode=2d&date=2026-12-23");
  const map = page.getByRole("application", { name: /校园地图/ });
  await expect(map).toHaveAttribute("data-zoom", /\d+\.\d+/);
  await expect(map).toHaveAttribute("data-scope", "east");
  await expect(map.getByRole("button", { name: "第一教学楼" })).toBeVisible();
  await expect(map.getByRole("button", { name: "东区图书馆" })).toBeVisible();
  const url = page.url();
  const zoom = () => map.evaluate((element) => Number(element.dataset.zoom));
  const initial = await zoom();
  await map.hover();
  await page.mouse.wheel(0, -8);
  await expect.poll(zoom).toBeGreaterThan(initial);

  await page.mouse.wheel(0, 180);
  await expect.poll(zoom).toBeLessThan(initial * 0.95);
  await expect(map.locator("#paper")).toBeVisible();
  await expect(map).toHaveAttribute("data-scope", "east");
  await expect(page).toHaveURL(url);

  await page.getByRole("button", { name: "全校概览", exact: true }).click();
  await expect(map).toHaveAttribute("data-scope", "all");
  await page.goBack();
  await expect(map).toHaveAttribute("data-scope", "east");
});

test("pinch keeps the classroom under the fingers and continues dragging after one lifts", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/campus/map/lite?room=3A103&mode=2d&date=2026-12-23");
  const map = page.getByRole("application", { name: /校园地图/ });
  const room = page.locator("#room-layer .current polygon");
  await expect(room).toBeVisible();
  await expect(page.locator("#content .room-agenda")).toContainText(
    "当天无已公布课程",
  );
  const url = page.url();
  const frame = await map.boundingBox();
  if (!frame) throw new Error("The campus map has no visible area");
  const center = {
    x: Math.round(frame.x + frame.width * 0.4),
    y: Math.round(frame.y + frame.height * 0.65),
  };
  const roomRect = () =>
    room.evaluate((polygon) => {
      const { x, y, width, height } = polygon.getBoundingClientRect();
      return { x, y, width, height };
    });
  const before = await roomRect();
  const session = await page.context().newCDPSession(page);
  if (!isMobile)
    await session.send("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 2,
    });
  const spread = (x: number, y: number, halfSpan: number) => [
    { id: 1, x: x - halfSpan, y },
    { id: 2, x: x + halfSpan, y },
  ];
  const moved = { x: center.x + 24, y: center.y - 12 };
  const [left, right] = spread(moved.x, moved.y, 48);
  const factor = 48 / 36;
  const expected = {
    x: moved.x + (before.x - center.x) * factor,
    y: moved.y + (before.y - center.y) * factor,
    width: before.width * factor,
    height: before.height * factor,
  };
  const geometryError = async (dx = 0, dy = 0) => {
    const box = await roomRect();
    return Math.max(
      Math.abs(box.x - expected.x - dx),
      Math.abs(box.y - expected.y - dy),
      Math.abs(box.width - expected.width),
      Math.abs(box.height - expected.height),
    );
  };
  try {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: spread(center.x, center.y, 36),
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [left, right],
    });
    await expect.poll(() => geometryError()).toBeLessThan(2);

    // Chromium keeps the other contact active when ending only this ID.
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [right],
    });
    for (const [dx, dy] of [
      [-4, 0],
      [-8, 0],
      [-30, 14],
    ]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...left, x: left.x + dx, y: left.y + dy }],
      });
    }
    await expect.poll(() => geometryError(-30, 14)).toBeLessThan(2);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator("#room-layer .current")).toHaveAttribute(
      "data-v",
      "3A103",
    );
    await expect(page).toHaveURL(url);
  } finally {
    await session.detach();
  }
});
