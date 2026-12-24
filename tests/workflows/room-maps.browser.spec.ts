import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("shared room lookups render before scripts and preserve an early edit", async ({
  page,
}) => {
  const modules = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/**/*.js", async (route) => {
    await modules.promise;
    await route.continue();
  });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/catalog/rooms/"))
      requests.push(request.url());
  });
  const main = page.getByRole("main");
  const input = main.getByRole("searchbox", { name: "Room code" });
  const unavailable = main.getByText(
    "A map is not available for this room yet.",
  );
  const ready = page.waitForResponse("**/_internal/shell-bootstrap");
  try {
    await page.goto("/catalog/rooms?room=ROOMX", { waitUntil: "commit" });
    await expect(unavailable).toBeVisible();
    await expect(input).toHaveValue("ROOMX");
    await input.fill("３a--204");
  } finally {
    modules.resolve();
  }

  await ready;
  await expect(input).toHaveValue("３a--204");
  await input.press("Enter");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveAccessibleDescription(/64 characters/);
  await expect(unavailable).toHaveCount(0);
  await input.fill("  ｒoomx ");
  await input.press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("room") === "ｒoomx",
  );
  await expect(main.getByText("ROOMX", { exact: true })).toBeVisible();
  await expect(unavailable).toBeVisible();
  await expect(main.getByRole("button", { name: "Open map" })).toHaveCount(0);
  await page.goBack();
  await expect(input).toHaveValue("３a--204");
  await page.goForward();
  await expect(input).toHaveValue("ｒoomx");
  expect(requests).toEqual([]);
});

test("a sample room opens the published map and returns focus to the chosen control", async ({
  page,
  isMobile,
}) => {
  await page.goto("/catalog/rooms/ROOMX");
  const main = page.getByRole("main");
  const start = await page.evaluate(() => history.length);
  await main.getByRole("link", { name: "Back to room search" }).click();
  const input = main.getByRole("searchbox", { name: "Room code" });
  await expect(input).toHaveValue("ROOMX");
  await input.clear();
  await input.press("Enter");
  await expect(page).toHaveURL("/catalog/rooms");
  const reference = await page.request.get("/api/catalog/rooms/3A204/map");
  await expect(reference).toBeOK();
  const map = await reference.json();
  expect(map.code).toBe("3A204");

  const interrupt = Promise.withResolvers<void>();
  const imageRequests = `${map.imageUrl}*`;
  if (map.imageUrl) {
    await page.route(imageRequests, async (route) => {
      await interrupt.promise;
      await route.abort("failed");
    });
  }
  await main.getByRole("link", { name: "3A204", exact: true }).click();
  await expect(page).toHaveURL("/catalog/rooms/3A204");
  await expect(main.getByRole("heading", { name: "3A204" })).toBeVisible();
  const preview = main.getByRole("link", {
    name: "View the location map for 3A204",
  });
  const open = main.getByRole("button", { name: "Open map" });

  // The public static host can be offline. The page must agree with the real API.
  if (map.status === "unavailable") {
    expect(map.imageUrl).toBeNull();
    await expect(
      main.getByText("A map is not available for this room yet."),
    ).toBeVisible();
    await expect(preview).toHaveCount(0);
    await expect(open).toHaveCount(0);
    return;
  }

  await expect(preview).toHaveAttribute("href", map.imageUrl);
  if (isMobile) await preview.tap();
  else await preview.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Location map for 3A204" });
  const image = dialog.getByRole("img", { name: "Floor map for 3A204" });
  try {
    await expect(dialog.getByRole("status")).toHaveText("Loading map…");
    await expect(
      dialog.getByRole("button", { name: "Zoom in" }),
    ).toBeDisabled();
  } finally {
    interrupt.resolve();
  }
  await expect(dialog.getByRole("status")).toHaveText(
    "The floor map didn’t load.",
  );
  await expect(
    dialog.getByRole("link", { name: "Full-size image" }),
  ).toHaveAttribute("href", map.imageUrl);
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  const retry = main.getByRole("button", { name: "Retry" });
  await retry.click();
  await expect(preview).toBeFocused();
  await expect(retry).toBeVisible();
  const failedSrc = await preview.locator("img").getAttribute("src");
  expect(failedSrc).not.toBe(map.imageUrl);

  await preview.press("Enter");
  await expect(dialog.getByRole("status")).toHaveText(
    "The floor map didn’t load.",
  );
  await page.unroute(imageRequests);
  await dialog.getByRole("button", { name: "Retry" }).click();
  await expect(
    dialog.getByRole("region", { name: "Floor map for 3A204" }),
  ).toBeFocused();
  const recoveredSrc = await image.evaluate((el: HTMLImageElement) => el.src);
  expect(recoveredSrc).not.toBe(failedSrc);
  expect(recoveredSrc.split("?")[0]).toBe(map.imageUrl);
  await image.evaluate(async (element: HTMLImageElement) => {
    await element.decode();
    await new Promise(requestAnimationFrame);
  });
  await expect(image).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("");
  const width = await image.evaluate((element) => element.clientWidth);
  expect(width).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await expect(dialog.getByText("125%")).toBeVisible();
  await expect
    .poll(() => image.evaluate((element) => element.clientWidth))
    .toBeGreaterThan(width);
  await dialog.getByRole("button", { name: /Reset zoom/ }).click();
  await expect(dialog.getByText("100%")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  // A successful dialog retry also restores the preview.
  await expect(retry).toHaveCount(0);
  await expect(preview.locator("img")).toHaveAttribute("src", recoveredSrc);
  await preview
    .locator("img")
    .evaluate((element: HTMLImageElement) => element.decode());
  await expect(preview.locator("img")).toBeVisible();
  // Jump directly between the two room pages, as in the browser's Back menu.
  const distance = (await page.evaluate(() => history.length)) - start;
  expect(distance).toBeGreaterThan(0);
  await open.click();
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  await page.evaluate((steps) => history.go(-steps), distance);
  await expect(main.getByRole("heading", { name: "ROOMX" })).toBeVisible();
  await page.evaluate((steps) => history.go(steps), distance);
  await expect(main.getByRole("heading", { name: "3A204" })).toBeVisible();
  await expect(dialog).toBeHidden();

  await open.click();
  await expect(dialog.getByText("100%")).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(open).toBeFocused();
});

test("classroom codes link to maps and named venues retain the building", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902001?view=table");
  const main = page.getByRole("main");
  const exam = main.locator("#exams");
  await expect(exam.getByText("一教101", { exact: true })).toBeVisible();
  await expect(exam.locator('a[href^="/catalog/rooms/"]')).toHaveCount(0);

  const rooms = main.getByRole("link", {
    name: "View the location map for Room 101",
  });
  await expect(rooms).toHaveCount(1);
  await expect(rooms).toHaveAttribute("href", "/catalog/rooms/101");
  const lab = "西区电三楼计院机房516 519";
  const timetable = main.locator("#arrangements");
  await expect(timetable.getByText(lab, { exact: true })).toBeVisible();
  await expect(timetable.locator('a[href^="/catalog/rooms/"]')).toHaveCount(1);
  await expect(
    timetable.getByRole("link", { name: "东校区体育场" }),
  ).toHaveAttribute("href", "/campus/map?place=east.field");

  const feed = await page.request.get(
    "/api/catalog/sections/9902001/calendar.ics",
  );
  await expect(feed).toBeOK();
  const events = (await feed.text()).split("BEGIN:VEVENT");
  for (const location of [lab, "一教101"]) {
    const event = events.find((block) =>
      block.includes(`LOCATION:${location}\r\n`),
    );
    expect(event).toBeDefined();
    expect(event).not.toContain("ATTACH");
  }
});
