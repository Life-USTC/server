import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("classroom codes link to maps and named venues retain the building", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902001");
  const main = page.getByRole("main");
  const exam = main.locator("#exams");
  await expect(exam.getByText("一教101", { exact: true })).toBeVisible();
  await expect(exam.locator('a[href^="/campus/map?room="]')).toHaveCount(0);

  const lab = "西区电三楼计院机房516 519";
  const timetable = main.locator("#schedule");
  await expect(timetable.getByText(lab, { exact: true }).first()).toBeVisible();
  await expect(
    timetable.locator('a[href^="/campus/map?room=101&date="]').first(),
  ).toBeVisible();
  await expect(
    timetable.getByRole("link", { name: "东校区体育场" }).first(),
  ).toHaveAttribute("href", "/campus/map?place=east.field");

  const feed = await page.request.get(
    "/api/catalog/sections/9902001/calendar.ics",
  );
  await expect(feed).toBeOK();
  const events = (await feed.text())
    .replace(/\r\n[ \t]/g, "")
    .split("BEGIN:VEVENT");
  expect(
    events.some((event) =>
      event.includes(
        "校园地图 · 101: https://life-ustc.tiankaima.dev/campus/map?room=101",
      ),
    ),
  ).toBe(true);
  expect(events.join("")).not.toContain("ATTACH");
  const labEvent = events.find((block) =>
    block.includes(`LOCATION:${lab}\r\n`),
  );
  const examEvent = events.find((block) =>
    block.includes("UID:https://life-ustc.tiankaima.dev/exam/"),
  );
  expect(labEvent).toBeDefined();
  expect(examEvent).toContain("LOCATION:一教101\r\n");
  expect(labEvent).not.toContain("/campus/map?room=");
  expect(examEvent).not.toContain("/campus/map?room=");
});

test("campus map bookmarks follow the selected classroom", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const code = isMobile ? "3A103" : "3A104";
  const endpoint = `/api/workspace/saved-items/room/${code}`;
  await expect(await page.request.delete(endpoint)).toBeOK();
  try {
    await page.goto(`/campus/map/lite?room=${code}`);
    const button = page.locator(`[data-save-target="room/${code}"]`);
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(async () => (await (await page.request.get(endpoint)).json()).saved)
      .toBe(false);
    await page.locator('.room-shape[data-v="3A102"] polygon').first().click();
    await expect(button).toHaveCount(0);
    await expect(page.locator('[data-save-target="room/3A102"]')).toBeVisible();
  } finally {
    await page.request.delete(endpoint);
  }
});
