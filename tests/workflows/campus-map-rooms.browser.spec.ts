import { expect, test } from "@playwright/test";

test.use({ locale: "zh-CN" });

test("a teaching building notice can open before related records arrive", async ({
  page,
}) => {
  const release = Promise.withResolvers<void>();
  await page.route("**/campus/map/records?**", async (route) => {
    await release.promise;
    await route.continue();
  });
  const response = page.waitForResponse("**/campus/map/records?**");
  try {
    await page.goto(
      "/campus/map?place=west.teaching-3-ab&date=2026-12-19&time=06:15&panel=place&section=notices&mode=2d",
    );
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("button", { name: "三教 A、B、C 楼研考封闭" }),
    ).toBeVisible();
  } finally {
    release.resolve();
  }
  expect((await response).ok()).toBe(true);
});

test("the same-floor classroom picker stays open when records finish loading", async ({
  page,
}) => {
  const release = Promise.withResolvers<void>();
  await page.route("**/campus/map/records?**", async (route) => {
    await release.promise;
    await route.abort();
  });
  await page.goto("/campus/map/lite?room=3A103");
  const card = page.locator("#content .class-card");
  const rooms = card.getByRole("group", { name: "1F 教室" });
  await card.getByText("同层教室", { exact: true }).click();
  await expect(rooms).toBeVisible();
  release.resolve();
  await expect(
    card.getByRole("button", { name: "重试加载相关内容" }),
  ).toBeVisible();
  await expect(rooms).toBeVisible();
  await rooms.getByRole("button", { name: "3A104" }).click();
  await expect(page).toHaveURL(/[?&]room=3A104(?:&|$)/);
  await expect(rooms).toBeHidden();
});

test("adjacent room polygons select and highlight their own classroom", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/campus/map/lessons?**", (route) => {
    requests.push(
      new URL(route.request().url()).searchParams.get("building") ?? "",
    );
    return route.fulfill({ json: [] });
  });

  await page.goto("/campus/map/lite?room=3A103");
  const activeFloor = page.locator('#room-layer [data-level="1"]');
  await expect(activeFloor).toHaveAttribute("aria-hidden", "false");
  await expect(activeFloor.locator(".current")).toHaveAttribute(
    "data-v",
    "3A103",
  );
  await expect(page.locator(".room-agenda")).toContainText("当天无已公布课程");

  for (const code of ["3A102", "3A103", "3A104"]) {
    await activeFloor.locator(`.room-shape[data-v="${code}"] polygon`).click();
    await expect(activeFloor.locator(".current")).toHaveAttribute(
      "data-v",
      code,
    );
    await expect(page.locator("#floor-view header strong")).toHaveText(
      `${code} · 1F`,
    );
    await expect(page).toHaveURL(new RegExp(`[?&]room=${code}(?:&|$)`));
  }
  const card = page.locator("#content .class-card");
  await expect(card.locator(".slim-title p")).toContainText("1F");
  await expect(
    page.getByRole("button", { name: "保存楼层定位图" }),
  ).toHaveCount(0);
  await card.getByText("同层教室", { exact: true }).click();
  const rooms = card.getByRole("group", { name: "1F 教室" });
  await expect(rooms.getByRole("button", { name: "3A104" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await rooms.getByRole("button", { name: "3A102" }).click();
  await expect(activeFloor.locator(".current")).toHaveAttribute(
    "data-v",
    "3A102",
  );
  await page.goBack();
  await expect(activeFloor.locator(".current")).toHaveAttribute(
    "data-v",
    "3A104",
  );
  await page.getByRole("button", { name: "返回建筑" }).click();
  await expect(
    card.getByRole("navigation", { name: "切换楼层" }),
  ).toBeVisible();
  const firstFloor = card.getByRole("group", { name: "1F 教室" });
  await firstFloor.getByRole("button", { name: "3A103" }).click();
  await expect(activeFloor.locator(".current")).toHaveAttribute(
    "data-v",
    "3A103",
  );
  expect(requests).toEqual(["w260224955"]);
});

test("a classroom without a floor plan shows course errors and can retry", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/campus/map/lessons?**", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params.toString());
    if (requests.length === 1) {
      await route.fulfill({ status: 503 });
      return;
    }
    const rows =
      params.get("building") === "w1553426846"
        ? [
            [
              "Catalog-A",
              "08:00",
              "09:35",
              "太湖路课程",
              "01",
              23,
              1,
              "TH-A101",
            ],
            ["TH-A102", "08:00", "09:35", "隔壁课程", "02", 24, 2, "TH-A102"],
          ]
        : [["MS308", "10:00", "11:35", "数学课程", "03", 25, 3, "数院308"]];
    await route.fulfill({ json: rows });
  });

  await page.goto("/campus/map/lite?room=TH-A101&date=2026-12-23");
  const agenda = page.locator("#content .room-agenda");
  await expect(agenda.getByRole("status")).toHaveText("课程加载失败");
  await agenda.getByRole("button", { name: "重试" }).click();
  await expect(
    agenda.getByRole("link", { name: "太湖路课程" }),
  ).toHaveAttribute("href", /\/catalog\/sections\/23$/);
  await expect(agenda.getByText("隔壁课程")).toHaveCount(0);
  await expect(page.locator("#floor-view")).toHaveCount(0);

  await page.goto(
    "/campus/map/lite?room=MS308&date=2026-12-23&panel=place&section=courses",
  );
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "数学课程" }),
  ).toBeVisible();
  await expect(page.locator("#floor-view")).toHaveCount(0);
  expect(requests).toEqual([
    "date=2026-12-23&building=w1553426846",
    "date=2026-12-23&building=w1553426846",
    "date=2026-12-23&building=w298766164",
  ]);
});

test("public lessons require a known classroom building", async ({
  request,
}) => {
  const endpoint = "/campus/map/lessons?date=2026-12-23";
  expect((await request.get(endpoint)).status()).toBe(400);
  expect((await request.get(`${endpoint}&building=w0`)).status()).toBe(400);
  expect((await request.get(`${endpoint}&building=w298766164`)).ok()).toBe(
    true,
  );
});

test("imported discipline room spellings open the same traced classroom", async ({
  page,
}) => {
  await page.goto("/campus/map/lite?campus=high");
  await page.locator("#search").fill("G2RB503");
  await page.locator('#content [data-v="G2-B503"]').first().click();
  await expect(page.locator("#room-layer .current")).toHaveAttribute(
    "data-v",
    "G2-B503",
  );
  await expect(page).toHaveURL(/[?&]room=G2-B503(?:&|$)/);
  await page.goto("/campus/map/lite?room=G2RB503");
  await expect(page.locator("#room-layer .current")).toHaveAttribute(
    "data-v",
    "G2-B503",
  );
});
