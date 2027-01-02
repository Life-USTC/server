import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("the dialog keeps event matches beside links and opens the filtered activity list", async ({
  page,
  isMobile,
}) => {
  const ready = page.waitForResponse("**/_internal/shell-bootstrap");
  await page.goto("/catalog/courses");
  await ready;
  if (isMobile) await page.getByRole("button", { name: "Open search" }).click();
  else await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("combobox");
  await expect(field).toBeFocused();
  await dialog.getByRole("button", { name: "志愿服务", exact: true }).click();
  const events = dialog.getByRole("group", { name: "Activities" });
  await expect(events.getByRole("option").first()).toContainText(
    "五育活动 · 志愿服务",
  );
  await field.fill("第二课堂");
  await expect(events.getByRole("option")).toHaveCount(2);
  await expect(events.getByRole("option").last()).toContainText(
    "Time to be announced",
  );
  const link = dialog.getByRole("group", { name: "Links" }).getByRole("option");
  await expect(link).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).press("Tab");
  await expect(
    events.getByRole("link", { name: "View all Activities" }),
  ).toBeFocused();
  await field.press("ArrowDown");
  await expect(events.getByRole("option").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(link).toBeFocused();
  await field.fill("摄影 图书馆");
  await expect(events.getByRole("option")).toHaveCount(1);
  await expect(events.getByRole("option")).toContainText("校园摄影");
  await events.getByRole("link", { name: "View all Activities" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/activities" &&
      url.searchParams.get("search") === "摄影 图书馆",
  );
  const main = page.getByRole("main");
  await expect(
    main.getByRole("searchbox", { name: "Name, place or organizing unit" }),
  ).toHaveValue("摄影 图书馆");
  await expect(
    main.getByRole("link", { name: /^社团周末活动 · 校园摄影/ }),
  ).toBeVisible();
});

test("the search page opens the event and school organizer independently", async ({
  page,
}) => {
  await page.goto("/search?q=Primary+Unit");
  const main = page.getByRole("main");
  const field = main.getByRole("combobox");
  const events = main.getByRole("group", { name: "Activities" });
  const organizers = main.getByRole("group", { name: "Organizers" });
  await expect(events.getByRole("option")).toContainText(
    "2026-05-10 14:00–16:00",
  );
  await expect(organizers.getByRole("option")).toContainText("Primary Unit");
  await field.press("ArrowDown");
  await expect(events.getByRole("option")).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-activity-page]")).toHaveAttribute(
    "href",
    "/activities/dev-scenario-young-event",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL("/search?q=Primary+Unit");
  await expect(field).toHaveValue("Primary Unit");
  await organizers.getByRole("option").click();
  await expect(page).toHaveURL(
    "/catalog/young-organizers/school%3Afixture-young-unit",
  );
  await expect(
    main.getByRole("heading", { name: "Primary Unit" }),
  ).toBeVisible();
  await page.goBack();
  await field.fill("Organizer A");
  await expect(organizers.getByRole("option")).toContainText("Organizer A");
  await organizers.getByRole("link", { name: "View all Organizers" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/catalog/young-organizers" &&
      url.searchParams.get("search") === "Organizer A",
  );
  await expect(
    main.getByRole("searchbox", { name: "Search organizer names" }),
  ).toHaveValue("Organizer A");
  await expect(
    main.getByRole("link", { name: "Organizer A", exact: true }),
  ).toBeVisible();
});

test("a partial room code opens campus map search and a normalized code opens the map", async ({
  page,
}) => {
  await page.goto("/search?q=3A20");
  const main = page.getByRole("main");
  const rooms = main.getByRole("group", { name: "Rooms" });
  await expect(rooms.getByRole("option", { name: /^3A204/ })).toContainText(
    "第三教学楼 A、B 楼",
  );
  await rooms.getByRole("link", { name: "View all Rooms" }).click();
  await expect(page).toHaveURL("/campus/map?q=3A20");
  await page.goto("/search?q=３ａ２０４");
  await rooms.getByRole("option", { name: /^3A204/ }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/campus/map" &&
      url.searchParams.get("room") === "3A204",
  );
  await expect(page.locator("#mapview")).toBeVisible();
});
