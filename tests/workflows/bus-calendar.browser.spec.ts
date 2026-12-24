import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("the month popover leaves the board in place and selects a service date", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-11T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2");
  const date = page.getByTitle("Travel date", { exact: true });
  const journey = page.locator("[data-bus-journey]");
  const calendar = page.getByRole("dialog", { name: "Choose travel date" });

  await expect(journey).toBeVisible();
  const before = await journey.boundingBox();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-11");
  await date.press("Enter");
  await expect(date).toHaveAttribute("aria-expanded", "true");
  await expect(calendar).toBeVisible();
  await expect(calendar.getByRole("grid")).toBeVisible();
  await expect(calendar.getByLabel("Month", { exact: true })).toBeVisible();
  await expect(calendar.getByLabel("Year", { exact: true })).toBeVisible();
  await expect.poll(() => journey.boundingBox()).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();

  await date.click();
  await expect(calendar).toBeVisible();
  await page.getByRole("heading", { name: "Shuttle Bus", level: 1 }).click();
  await expect(calendar).toBeHidden();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-11");

  await date.click();
  await calendar
    .getByRole("gridcell", { name: "Sunday, December 13, 2026" })
    .click();
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-13");
  await expect(journey).toContainText("06:50");
  await expect(journey).not.toContainText("21:20");

  await date.click();
  await calendar
    .getByRole("gridcell", { name: "Sunday, December 13, 2026" })
    .click();
  await expect(calendar).toBeHidden();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-13");

  // At enlarged text size, the day controls still update the selected journey.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "175%";
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return scrollWidth - clientWidth;
      }),
    )
    .toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-14");
  await expect(journey).toContainText("06:50");
  await date.click();
  await calendar.getByRole("button", { name: "Today", exact: true }).click();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-11");

  await date.click();
  await expect(calendar).toBeVisible();
  await expect
    .poll(() =>
      calendar.evaluate((element) => {
        const { left, right } = element.getBoundingClientRect();
        return Math.max(0, -left, right - document.documentElement.clientWidth);
      }),
    )
    .toBeLessThanOrEqual(1);
  await calendar.getByLabel("Month", { exact: true }).selectOption("11");
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-12-11");
  await calendar
    .getByRole("gridcell", { name: "Wednesday, November 18, 2026" })
    .click();
  await expect(calendar).toBeHidden();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-11-18");
  await expect(journey).toContainText("06:50");
});

test("summer service shows the published departure and estimated arrival", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-08-05T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2");
  const journey = page.locator("[data-bus-journey]");
  await expect(journey).toContainText("08:15");
  await expect(journey).toContainText("~08:25");
});

test("the finance line disappears during the holiday and returns on a makeup day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.clock.setFixedTime(new Date("2026-09-30T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=8");
  const journey = page.locator("[data-bus-journey]");
  await expect(journey).toContainText("07:35");

  await page.getByRole("button", { name: "Next day", exact: true }).click();
  const date = page.getByTitle("Travel date", { exact: true });
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-10-01");
  await expect(page.locator('[data-bus-destination="8"]:visible')).toHaveCount(
    0,
  );
  await expect(journey).toContainText(
    "No shuttle timetable is in effect on this date.",
  );
  await expect(journey).not.toContainText("07:35");
  const west = page.locator('[data-bus-destination="2"]:visible');
  await page.locator("[data-bus-back]:visible").click();
  await west.click();
  await expect(journey).toContainText("06:50");

  await date.click();
  await page
    .getByRole("dialog", { name: "Choose travel date" })
    .getByRole("gridcell", { name: "Saturday, October 10, 2026" })
    .click();
  await expect(date.locator("time")).toHaveAttribute("datetime", "2026-10-10");
  // The Saturday makeup schedule includes a weekday-only departure.
  await expect(journey).toContainText("09:20");
  await page.locator("[data-bus-back]:visible").click();
  await page.locator('[data-bus-destination="8"]').click();
  await expect(journey).toContainText("07:35");
});

test("the last day of term does not extend into an unpublished winter break", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-01-15T06:00:00+08:00"));
  await page.goto("/catalog/bus?from=7&to=1");
  const journey = page.locator("[data-bus-journey]");
  await expect(journey).toContainText("07:10");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(
    page.getByText(
      "The university has not published a timetable for this date.",
    ),
  ).toBeVisible();
  await expect(journey).not.toBeVisible();
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(journey).toContainText("07:10");
});

test("a dated link to a newly served stop survives reload and Shanghai midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-20T23:57:00+08:00") });
  await page.goto("/catalog/bus?from=9&to=1&date=2026-12-21");
  const journey = page.locator("[data-bus-journey]");
  await expect(
    journey.getByRole("heading", { name: /高新南门.*东区/ }),
  ).toBeVisible();
  await expect(journey).toContainText("07:20");
  await expect(journey).toContainText("07:40");
  await expect(journey).not.toContainText("09:10");
  await page.reload();
  await expect(journey).toContainText("07:20");
  await page.clock.fastForward(4 * 60_000);
  await expect(journey).toContainText("07:20");
  await expect(page).toHaveURL("/catalog/bus?from=9&to=1&date=2026-12-21");

  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(page.getByRole("main")).not.toContainText("07:20");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(journey).toContainText("07:20");
});

test("the date controls remain available before the first published timetable", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-07-31T23:00:00+08:00"));
  await page.goto("/catalog/bus?from=1&to=2");
  const unavailable = page.getByText(
    "The university has not published a timetable for this date.",
  );
  await expect(unavailable).toBeVisible();
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(unavailable).toHaveCount(0);
  await expect(page.locator("[data-bus-journey]")).toContainText("07:30");
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(unavailable).toBeVisible();
  await expect(page.locator("[data-bus-journey]")).not.toBeVisible();
});
