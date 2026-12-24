import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("summer service shows the published departure and estimated arrival", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-08-05T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2");
  await page.getByRole("tab", { name: "Full timetable" }).click();
  await expect(
    page.getByRole("button", { name: /2026-08-05 · Summer break/ }),
  ).toBeVisible();
  const timetable = page.getByRole("table", { name: "Campus shuttle" });
  await expect(timetable).toContainText("08:15");
  await expect(timetable).toContainText("~08:25");
});

test("a holiday suspension affects the finance line without hiding other routes", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-30T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=8");
  await page.getByRole("tab", { name: "Full timetable" }).click();
  const timetable = page.getByRole("table", { name: "Campus shuttle" });
  await expect(timetable).toContainText("07:35");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /2026-10-01 · Holiday/ }),
  ).toBeVisible();
  await expect(
    page.getByText("This line is suspended on the selected date."),
  ).toBeVisible();
  await expect(timetable).toHaveCount(0);
  await page.getByRole("main").getByRole("button", { name: /^To\s/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "西区", exact: true })
    .click();
  await expect(timetable).toContainText("06:50");
});

test("the last day of term does not extend into an unpublished winter break", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-01-15T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=7&to=1");
  await page.getByRole("tab", { name: "Full timetable" }).click();
  const timetable = page.getByRole("table", { name: "Campus shuttle" });
  await expect(
    page.getByRole("button", { name: /2027-01-15 · In term/ }),
  ).toBeVisible();
  await expect(timetable).toContainText("07:10");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(
    page.getByText(
      "The university has not published a timetable for this date.",
    ),
  ).toBeVisible();
  await expect(timetable).toHaveCount(0);
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(timetable).toContainText("07:10");
});

test("a journey from a stop opening tomorrow survives a link, reload and a saved selection", async ({
  page,
}) => {
  const today = "2026-12-20";
  await page.clock.install({ time: new Date(`${today}T23:57:00+08:00`) });
  const origin = page
    .getByRole("main")
    .getByRole("button", { name: /^From\s/ });
  const live = page.getByRole("region", { name: "Next departure" });
  await page.goto("/catalog/bus?from=9&to=1");
  await expect(origin).toContainText("高新南门");
  await expect(live.locator("time")).toHaveText("07:20");
  await page.getByRole("tab", { name: "Full timetable", exact: true }).click();
  const timetable = page.getByRole("table", { name: "Campus shuttle" });
  await expect(
    page.getByRole("button", { name: new RegExp(today) }),
  ).toBeVisible();
  await expect(
    page.getByText("No trips are scheduled between these stops on this day."),
  ).toBeVisible();
  await expect(timetable).toHaveCount(0);
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(timetable).toContainText("07:20");
  await expect(timetable).not.toContainText("09:10");
  const map = page.getByRole("main").getByRole("link", { name: "Transit map" });
  await expect(map).toHaveAttribute("href", "/catalog/bus/map?view=timetable");
  await expect(
    page.getByRole("link", { name: "Stops on map" }),
  ).toHaveAttribute(
    "href",
    "/campus/map?tab=bus&panel=schedule&from=9&to=1&date=2026-12-21",
  );
  await page.reload();
  await expect(origin).toContainText("高新南门");
  await page.goto("/catalog/bus?from=1&to=9");
  await expect(origin).toContainText("东区");
  await expect(
    page.getByRole("main").getByRole("button", { name: /^To\s/ }),
  ).toContainText("西区");
  await page.evaluate(() =>
    localStorage.setItem(
      "life-ustc:recent-bus-route:v1",
      JSON.stringify({ startCampusId: 9, endCampusId: 1 }),
    ),
  );
  await page.goto("/catalog/bus");
  await expect(origin).toContainText("高新南门");
  await expect(live.locator("time")).toHaveText("07:20");
  // Keep the preview open while the new route actually starts operating.
  await page.getByRole("tab", { name: "Full timetable", exact: true }).click();
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(timetable).toContainText("07:20");
  await expect(map).toHaveAttribute("href", "/catalog/bus/map?view=timetable");
  await page.clock.fastForward(4 * 60_000);
  await expect(map).toHaveAttribute(
    "href",
    "/catalog/bus/map?from=9&to=1&view=timetable",
  );
  await expect(origin).toContainText("高新南门");
  await expect(timetable).toContainText("07:20");
});

test("shuttle map returns to the full timetable and selected route", async ({
  page,
}) => {
  await page.goto("/catalog/bus?from=2&to=1");
  await page.getByRole("tab", { name: "Full timetable" }).click();
  await page
    .getByRole("main")
    .getByRole("link", { name: "Transit map" })
    .click();
  const back = "/catalog/bus?from=2&to=1&view=timetable";
  await expect(page.locator("[data-breadcrumbs] a").last()).toHaveAttribute(
    "href",
    back,
  );
  await page.getByRole("link", { name: "Back to timetable" }).click();
  await expect(page).toHaveURL(back);
  await expect(
    page.getByRole("tab", { name: "Full timetable" }),
  ).toHaveAttribute("aria-selected", "true");
});

test("campus map and shuttle timetable share journey and service date", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-08-05T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2&view=timetable&date=2026-08-06");
  await expect(page.getByRole("button", { name: /2026-08-06/ })).toBeVisible();
  const stops = page.getByRole("link", { name: "Stops on map" });
  await expect(stops).toHaveAttribute(
    "href",
    "/campus/map?tab=bus&panel=schedule&from=1&to=2&date=2026-08-06",
  );
  await page.getByRole("tab", { name: /Upcoming/ }).click();
  await expect(stops).toHaveAttribute(
    "href",
    "/campus/map?tab=bus&panel=schedule&from=1&to=2&date=2026-08-05",
  );
});
