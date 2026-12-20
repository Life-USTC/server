import { expect, test } from "@playwright/test";

// Headless Chromium normally hides the very scrollbars that consume layout space.
test.use({
  locale: "zh-CN",
  reducedMotion: "reduce",
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
});

test("expanding the room directory keeps its controls in place", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(
    isMobile ? { width: 390, height: 844 } : { width: 1440, height: 880 },
  );
  await page.goto("/catalog/rooms");
  const campus = page.getByRole("button", { name: "未记录校区" });
  await expect(campus).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const scroller = page.locator(
    isMobile ? "html" : "[data-shell-scroll-container]",
  );
  const overflow = () =>
    scroller.evaluate((el) => el.scrollHeight - el.clientHeight);
  await expect.poll(overflow).toBe(0);
  const bounds = () =>
    campus.evaluate((el) => {
      const { x, width } = el.getBoundingClientRect();
      return { x, width };
    });
  const before = await bounds();
  await campus.click();
  await expect.poll(overflow).toBeGreaterThan(0);
  expect(await bounds()).toEqual(before);
  if (!isMobile) {
    // The desktop document should not consume another scrollbar width.
    expect(
      await page.evaluate(
        () => innerWidth - document.documentElement.offsetWidth,
      ),
    ).toBe(0);
  }
  await campus.click();
  await expect.poll(overflow).toBe(0);
  expect(await bounds()).toEqual(before);
});

test("expanding section details preserves the reading width", async ({
  page,
  isMobile,
}) => {
  // The laptop stacks the facts below the agenda, so expansion adds height.
  await page.setViewportSize(
    isMobile ? { width: 390, height: 844 } : { width: 1100, height: 720 },
  );
  await page.goto("/catalog/sections/9902004");
  const more = page.getByText("更多班级信息", { exact: true });
  const reading = page.locator("[data-detail-reading-stream]");
  const detail = page.locator("[data-detail-scroll-container]");
  const shell = page.locator("[data-shell-scroll-container]");
  // Measure the mounted pane. A separate delayed-start case exercises the
  // server-rendered control while this pane is being replaced.
  await expect(detail).toHaveAttribute("aria-busy", "false");
  await expect(more).toBeVisible();
  await page.locator("#comments").scrollIntoViewIfNeeded();
  await expect(
    page.getByText("还没有评论，分享你的体验与建议。"),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const overflow = () =>
    detail.evaluate((el) => el.scrollHeight - el.clientHeight);
  if (!isMobile) {
    // Leave enough room for the collapsed page, but not the additional facts.
    await page.setViewportSize({
      width: 1100,
      height: 720 + (await overflow()) + 20,
    });
    await expect.poll(overflow).toBe(0);
  }
  const bounds = () =>
    reading.evaluate((el) => {
      const { x, width } = el.getBoundingClientRect();
      return { x, width };
    });
  const before = await bounds();
  expect(before.width).toBeGreaterThan(0);
  await more.click();
  await expect(page.getByText("总学时", { exact: true })).toBeVisible();
  if (!isMobile) {
    await expect.poll(overflow).toBeGreaterThan(0);
    expect(
      await shell.evaluate(
        (el) => Math.round(el.getBoundingClientRect().width) - el.clientWidth,
      ),
    ).toBe(0);
  }
  expect(await bounds()).toEqual(before);
  await more.click();
  await expect(page.getByText("总学时", { exact: true })).toBeHidden();
  if (!isMobile) await expect.poll(overflow).toBe(0);
  expect(await bounds()).toEqual(before);
});
