import { expect, type Locator, type Page } from "@playwright/test";
import { selectDetailTab } from "../../utils/locators";
import {
  detailScrollViewport,
  expectNoPageHorizontalOverflow,
  gotoAndWaitForReady,
} from "../../utils/page-ready";
import { observeSectionDetailNavigation } from "../../utils/section-detail-navigation";
import { courseNames, teacherNames, test } from "./mobile-catalog-fixture";

async function locale(
  page: Page,
  value: "zh-cn" | "en-us",
  headers: Record<string, string>,
) {
  expect(
    (
      await page.request.post("/api/account/preferences", {
        headers,
        data: { locale: value },
      })
    ).status(),
  ).toBe(200);
}
async function readableHeading(page: Page, name: string) {
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(name);
  await expect(heading).toBeInViewport();
  const geometry = await heading.evaluate((element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      fontSize: Number.parseFloat(style.fontSize),
      lineHeight: Number.parseFloat(style.lineHeight),
      height: rect.height,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      left: rect.left,
      right: rect.right,
      viewport: innerWidth,
    };
  });
  expect(geometry.fontSize).toBeGreaterThanOrEqual(24);
  expect(geometry.lineHeight).toBeGreaterThanOrEqual(geometry.fontSize);
  expect(geometry.height).toBeGreaterThanOrEqual(geometry.lineHeight - 1);
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.clientWidth + 1);
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport);
  await expectNoPageHorizontalOverflow(page);
}
async function reachable(locator: Locator) {
  await expect(async () => {
    await locator.scrollIntoViewIfNeeded();
    await expect(locator).toBeInViewport();
  }).toPass({ timeout: 5000 });
}

test("course.mobile-detail-hierarchy", { tag: "@Course/Web" }, async ({
  page,
  mobile: { fixture, user },
  catalogSubscriptionRun,
}) => {
  await catalogSubscriptionRun(
    user,
    { calendarMessages: [] },
    async (effects) => {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const language of ["zh-cn", "en-us"] as const) {
          await locale(page, language, effects.headers);
          await gotoAndWaitForReady(
            page,
            `/catalog/courses/${fixture.courses[0].jwId}`,
          );
          await readableHeading(
            page,
            language === "en-us"
              ? `${courseNames[language]} (${courseNames["zh-cn"]})`
              : courseNames[language],
          );
          const code = page.getByTestId("course-public-code");
          await expect(code).toHaveText("MATH-MOBILE-101");
          await expect(code).toBeInViewport();
          await expect(code).toHaveCSS("font-family", /mono/i);
          await selectDetailTab(page, "sections");
          const offering = page.locator(
            `#sections a[href="/catalog/sections/${fixture.sections[0].jwId}"]:visible`,
          );
          await reachable(offering);
          await expect(offering).toContainText(teacherNames[language]);
          await expect(offering).toContainText(
            language === "zh-cn" ? "2026年秋季学期" : "Fall 2026",
          );

          const expectSectionDetailReady = observeSectionDetailNavigation(
            page,
            effects,
            fixture.sections[0].jwId,
            "anonymous",
          );
          await offering.click();
          await expect(page).toHaveURL(
            new RegExp(`/catalog/sections/${fixture.sections[0].jwId}$`),
          );
          await expectSectionDetailReady();
        }
      }
    },
  );
});

test("teacher.mobile-detail-hierarchy", { tag: "@Teacher/Web" }, async ({
  page,
  mobile: { fixture, user },
  catalogSubscriptionRun,
}) => {
  await catalogSubscriptionRun(
    user,
    { calendarMessages: [] },
    async (effects) => {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const language of ["zh-cn", "en-us"] as const) {
          await locale(page, language, effects.headers);
          await gotoAndWaitForReady(
            page,
            `/catalog/teachers/${fixture.teachers[0].id}`,
          );
          await readableHeading(
            page,
            language === "en-us"
              ? `${teacherNames[language]} (${teacherNames["zh-cn"]})`
              : teacherNames[language],
          );
          await selectDetailTab(page, "overview");
          const department = page
            .locator("#main-content")
            .getByText(
              language === "zh-cn"
                ? fixture.departments[0].nameCn
                : (fixture.departments[0].nameEn ?? ""),
              { exact: true },
            );
          await reachable(department);
          const title = page
            .locator("#main-content")
            .getByText(
              language === "zh-cn"
                ? fixture.titles[0].nameCn
                : (fixture.titles[0].nameEn ?? ""),
              { exact: true },
            );
          await reachable(title);
          await selectDetailTab(page, "sections");
          const offering = page.locator(
            `#sections a[href="/catalog/sections/${fixture.sections[0].jwId}"]:visible`,
          );
          await reachable(offering);
          await expect(offering).toContainText(courseNames[language]);

          const expectSectionDetailReady = observeSectionDetailNavigation(
            page,
            effects,
            fixture.sections[0].jwId,
            "anonymous",
          );
          await offering.click();
          await expect(page).toHaveURL(
            new RegExp(`/catalog/sections/${fixture.sections[0].jwId}$`),
          );
          await expectSectionDetailReady();
        }
      }
    },
  );
});

test("section.mobile-detail-actions", { tag: "@Section/Web" }, async ({
  page,
  mobile: { fixture, user },
  catalogSubscriptionRun,
}) => {
  await catalogSubscriptionRun(
    user,
    { calendarMessages: [] },
    async (effects) => {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const language of ["zh-cn", "en-us"] as const) {
          await locale(page, language, effects.headers);
          await gotoAndWaitForReady(
            page,
            `/catalog/sections/${fixture.sections[0].jwId}`,
          );
          await readableHeading(page, courseNames[language]);
          await selectDetailTab(page, "overview");
          // The initial route already renders introduction; its tab marker can
          // match before navigation finishes and resets the reading scroll.
          await expect(page).toHaveURL(
            new RegExp(
              `/catalog/sections/${fixture.sections[0].jwId}/introduction$`,
            ),
          );
          await expect(
            page.locator('nav[data-shell-navigation="mobile"]'),
          ).toBeHidden();
          const overview = page.locator("#overview");
          const code = page
            .locator("[data-detail-identity]")
            .getByText(fixture.sections[0].code, {
              exact: true,
            });
          await expect(
            overview.locator("dd").filter({ hasText: /^32$/ }),
          ).toHaveCount(2);
          await reachable(code);
          await expect(code).toHaveCSS("font-family", /mono/i);
          for (const value of ["3.5", "12 / 40"])
            await reachable(overview.getByText(value, { exact: true }));
          await reachable(
            page
              .locator("[data-detail-identity]")
              .getByText(language === "zh-cn" ? "2026年秋季学期" : "Fall 2026"),
          );
          const teacher = page
            .locator("#main-content")
            .locator(`a[href="/catalog/teachers/${fixture.teachers[0].id}"]`)
            .first();
          await reachable(teacher);
          await expect(teacher).toContainText(teacherNames[language]);
          const readableTarget = await teacher.evaluate((link) => {
            const owner = document.querySelector(
              "[data-shell-scroll-container]",
            );
            const actions = document.querySelector(
              '[data-testid="section-mobile-primary-actions"]',
            );
            if (!owner || !actions)
              throw new Error("Missing mobile reading frame");
            const target = link.getBoundingClientRect();
            const viewport = owner.getBoundingClientRect();
            const actionBox = actions.getBoundingClientRect();
            // Inline links can span lines; their union center can be unpainted leading.
            const fragment = Array.from(link.getClientRects()).find(
              (rect) => rect.width > 0 && rect.height > 0,
            );
            if (!fragment)
              throw new Error("Teacher link has no painted rectangle");
            const hit = document.elementFromPoint(
              fragment.x + fragment.width / 2,
              fragment.y + fragment.height / 2,
            );
            const unownedScroll: string[] = [];
            for (let node = link.parentElement; node; node = node.parentElement)
              if (node !== owner && node.scrollTop !== 0)
                unownedScroll.push(node.tagName);
            return {
              top: target.top,
              bottom: target.bottom,
              viewportTop: viewport.top,
              viewportBottom: Math.min(viewport.bottom, actionBox.top),
              centerHitsTeacher: !!hit && link.contains(hit),
              unownedScroll,
            };
          });
          expect(readableTarget.top).toBeGreaterThanOrEqual(
            readableTarget.viewportTop,
          );
          expect(readableTarget.bottom).toBeLessThanOrEqual(
            readableTarget.viewportBottom,
          );
          expect(readableTarget.centerHitsTeacher).toBe(true);
          expect(readableTarget.unownedScroll).toEqual([]);
          expect(await page.evaluate(() => scrollY)).toBe(0);
          await expectNoPageHorizontalOverflow(page);

          await teacher.click();
          await expect(page).toHaveURL(
            new RegExp(`/catalog/teachers/${fixture.teachers[0].id}$`),
          );
        }
      }
    },
  );
});

async function actionBarAtViewportBottom(page: Page) {
  const bar = page.getByTestId("section-mobile-primary-actions");
  const navigation = page.locator("[data-mobile-primary-navigation]");
  await expect(bar).toBeInViewport();
  await expect(navigation).toBeVisible();
  const barBox = await bar.boundingBox();
  const navigationBox = await navigation.boundingBox();

  if (!barBox || !navigationBox)
    throw new Error("Missing mobile action or primary navigation geometry");
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(navigationBox.y);
  expect(barBox.y).toBeGreaterThanOrEqual(0);
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(
    (page.viewportSize()?.height ?? 0) + 1,
  );
  expect(
    await bar.evaluate((element) => getComputedStyle(element).bottom),
  ).toBe("0px");
  for (const button of await bar.getByRole("button").all()) {
    await expect(button).toBeEnabled();
    await expect(button).toBeInViewport();
    expect(
      await button.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(
          rect.x + rect.width / 2,
          rect.y + rect.height / 2,
        );
        return hit !== null && element.contains(hit);
      }),
    ).toBe(true);
  }
  return bar;
}
for (const domain of ["Calendar", "Subscription"] as const) {
  test(`section.mobile-sticky-actions ${domain}`, {
    tag: `@${domain}/Web`,
  }, async ({
    page,
    mobile: { fixture, user },
    catalogSubscriptionRun,
    isolatedWorker,
    mobileDb,
  }) => {
    await catalogSubscriptionRun(
      user,
      {
        calendarMessages: Array.from(
          { length: domain === "Subscription" ? 4 : 0 },
          () => ({
            type: "user" as const,
            userId: user.id,
          }),
        ),
      },
      async (effects) => {
        await page
          .context()
          .addCookies([(await isolatedWorker.createSession(user.id)).cookie]);
        await locale(page, "zh-cn", effects.headers);
        for (const width of [320, 390]) {
          await page.setViewportSize({ width, height: 844 });
          await gotoAndWaitForReady(
            page,
            `/catalog/sections/${fixture.sections[0].jwId}`,
          );
          await actionBarAtViewportBottom(page);
          const detailReading = detailScrollViewport(page);
          await expect(detailReading).toHaveCount(1);
          await detailReading.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
          await expect
            .poll(() =>
              detailReading.evaluate(
                (element) =>
                  element.scrollHeight -
                  element.clientHeight -
                  element.scrollTop,
              ),
            )
            .toBe(0);
          const bar = await actionBarAtViewportBottom(page);
          const finalFacts = await page.locator("#overview").boundingBox();
          const actionBounds = await bar.boundingBox();
          if (!finalFacts || !actionBounds)
            throw new Error("Missing final section facts or action geometry");
          expect(finalFacts.y + finalFacts.height).toBeLessThanOrEqual(
            actionBounds.y,
          );
          expect(await page.evaluate(() => scrollY)).toBe(0);
          expect(
            await detailScrollViewport(page).evaluate((node) => node.scrollTop),
          ).toBeGreaterThan(0);

          if (domain === "Calendar") {
            await bar
              .getByRole("button", { name: "订阅", exact: true })
              .click();
            await expect(page.getByRole("dialog")).toBeVisible();
            await page.keyboard.press("Escape");
            await expect(page.getByRole("dialog")).toHaveCount(0);
          }
          if (domain === "Subscription") {
            await bar
              .getByRole("button", { name: "订阅", exact: true })
              .click();
            const dialog = page.getByRole("dialog");
            await expect(dialog).toBeVisible();
            await dialog
              .getByRole("button", { name: "订阅", exact: true })
              .click();
            await expect(
              bar.getByRole("button", { name: "已订阅", exact: true }),
            ).toBeVisible();
            await expect
              .poll(() =>
                mobileDb((db) =>
                  db.userSectionSubscription.count({
                    where: {
                      userId: user.id,
                      sectionId: fixture.sections[0].id,
                    },
                  }),
                ),
              )
              .toBe(1);
            await bar
              .getByRole("button", { name: "已订阅", exact: true })
              .click();
            await dialog
              .getByRole("button", { name: "取消订阅班级", exact: true })
              .click();
            await page
              .getByRole("alertdialog")
              .getByRole("button", { name: "确认取消订阅", exact: true })
              .click();
            await expect(
              bar.getByRole("button", { name: "订阅", exact: true }),
            ).toBeVisible();
            await expect
              .poll(() =>
                mobileDb((db) =>
                  db.userSectionSubscription.count({
                    where: {
                      userId: user.id,
                      sectionId: fixture.sections[0].id,
                    },
                  }),
                ),
              )
              .toBe(0);
          }
        }
      },
    );
  });
}
