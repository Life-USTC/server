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
    page.getByRole("button", { name: /2027-01-15 · Weekday/ }),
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
  await page.clock.fastForward(4 * 60_000);
  await expect(origin).toContainText("高新南门");
  await expect(timetable).toContainText("07:20");
});

test("the shuttle picker switches between a pair and all departures from one stop", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-24T06:00:00+08:00"));
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/catalog/bus?from=2&to=1");
  const main = page.getByRole("main");
  const from = main.getByRole("button", { name: /^From\s/ });
  const to = main.getByRole("button", { name: /^To\s/ });
  await expect(from.locator("img")).toHaveAttribute(
    "src",
    "/atlas/sites/west.webp",
  );
  await expect(to.locator("img")).toHaveAttribute(
    "src",
    "/atlas/sites/east.webp",
  );
  await expect(
    main.getByRole("link", {
      name: /Transit map|Stops on map|school timetable/i,
    }),
  ).toHaveCount(0);
  const live = main.getByRole("region", { name: "Next departure" });
  await expect(live.locator("time")).toHaveText("~07:05");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(to).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Reverse" })).toHaveCount(0);
  await expect(live.locator("time")).toHaveText("07:00");
  await expect(live.getByRole("rowheader")).toHaveText([
    /高新/,
    /东区/,
    /南区/,
  ]);
  await main.getByRole("tab", { name: "Full timetable" }).click();
  const timetable = main.getByRole("table", { name: "Campus shuttle" });
  await expect(timetable).toContainText("07:00");
  await expect(timetable).toContainText("07:35");
  await from.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "东区", exact: true })
    .click();
  await expect(from).toContainText("东区");
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(to).toBeVisible();
  await expect(to).not.toContainText("东区");
});
