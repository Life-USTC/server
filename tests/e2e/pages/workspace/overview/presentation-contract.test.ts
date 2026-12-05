import { expect, type Page } from "@playwright/test";
import {
  type CalendarFixture,
  test,
} from "../../../utils/calendar-presentation-fixture";
import { assertPriorityView } from "../../../utils/property-priority";

async function signIn(page: Page, fixture: CalendarFixture) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([
      await fixture.createSignedSessionCookie(fixture.users[0].id),
      { name: "NEXT_LOCALE", value: "en-us", url: fixture.origin },
    ]);
}
const overviewUrl = (time = "09:30") =>
  `/?snapshotAt=${encodeURIComponent(`2026-04-29T${time}:00+08:00`)}`;

test("overview.decision-page", { tag: "@Overview/Web" }, async ({
  page,
  calendarRun,
}) => {
  await calendarRun(
    async () => {
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.context().clearCookies();
        await page.goto("/");

        const panels = page.locator("[data-home-panel]");
        const order = () =>
          panels.evaluateAll((items) =>
            items.map((item) => item.getAttribute("data-home-panel")),
          );
        const editor = page.locator('[aria-controls="home-layout-editor"]');
        for (const [preset, expected] of [
          [
            "day",
            ["schedule", "shortcuts", "news", "activities", "weather", "bus"],
          ],
          [
            "campus",
            ["news", "activities", "weather", "bus", "schedule", "shortcuts"],
          ],
          [
            "links",
            ["shortcuts", "weather", "bus", "schedule", "news", "activities"],
          ],
        ] as const) {
          await editor.click();
          await page.locator(`[data-preset="${preset}"]`).click();
          await expect.poll(order).toEqual(expected);
          await page.reload();

          await expect.poll(order).toEqual(expected);
        }
        await editor.click();
        await page.locator('[data-preset="day"]').click();
        await page
          .locator('[data-layout-row="schedule"] [data-width-toggle]')
          .click();
        await page.locator('[data-layout-row="news"] button').nth(1).click();
        await page.locator('[data-layout-row="news"] button').nth(1).click();
        await page.reload();
        await expect
          .poll(order)
          .toEqual([
            "news",
            "schedule",
            "shortcuts",
            "activities",
            "weather",
            "bus",
          ]);
        const news = await panels.nth(0).boundingBox();
        const schedule = await panels.nth(1).boundingBox();
        if (!news || !schedule) throw new Error("Missing home card");
        if (width === 390) expect(schedule.y).toBeGreaterThan(news.y);
        else {
          expect(schedule.y).toBe(news.y);
          const third = panels.nth(2);
          await panels.nth(0).evaluate((card) => {
            (card as HTMLElement).style.minHeight = "1000px";
          });
          await expect
            .poll(async () => (await third.boundingBox())?.x)
            .toBe(schedule.x);
          await panels.nth(1).evaluate((card) => {
            (card as HTMLElement).style.minHeight = "1500px";
          });
          await expect
            .poll(async () => (await third.boundingBox())?.x)
            .toBe(news.x);
        }
        await expect(
          page.getByTestId("home-sign-in").getByRole("link"),
        ).toHaveAttribute("href", "/account/sign-in");
        await expect(
          panels.locator('nav a[href="/catalog/links"]'),
        ).toBeVisible();
        await page.getByTestId("home-section-search").click();
        await expect(page).toHaveURL(/\/catalog\/sections$/);
        await expect(page.getByRole("searchbox")).toBeVisible();
      }
    },
    { accountIndex: 0, calendarTokenCreated: false },
  );
});

test("overview.workspace-card-priority", { tag: "@Overview/Web" }, async ({
  page,
  calendar: fixture,
  calendarDb,
  calendarRun,
}) => {
  // Fixed visible values make the four focus-card captures comparable while
  // users, records and resources still belong to this test's private fixture.
  const [course, homework] = await calendarDb((db) =>
    db.$transaction([
      db.course.update({
        where: { id: fixture.course.id },
        data: { nameEn: "Calendar focus course" },
      }),
      db.homework.update({
        where: { id: fixture.homework.id },
        data: {
          title: "Calendar focus homework",
          description: {
            create: { content: "Submit the weekly problem set." },
          },
        },
      }),
      db.section.update({
        where: { id: fixture.section.id },
        data: { code: "CALFOCUS.01" },
      }),
    ]),
  );
  await calendarRun(
    async () => {
      await signIn(page, fixture);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const [time, title, href, when, place] of [
          [
            "09:30",
            String(course.nameEn),
            `/catalog/sections/${fixture.section.jwId}/schedule`,
            "09:00",
            "Calendar teaching room",
          ],
          [
            "11:30",
            homework.title,
            `/catalog/sections/${fixture.section.jwId}/homework?homeworkId=${fixture.homework.id}`,
            "12:00",
            null,
          ],
        ] as const) {
          await page.goto(overviewUrl(time));
          const action = page.locator(`[data-agenda-view] a[href="${href}"]`);
          await expect(action.locator(".record-title")).toHaveText(title);
          await expect(action.locator(".when")).toContainText(when);
          if (place)
            await expect(action.locator(".place")).toContainText(place);
          else await expect(action.locator(".place")).toHaveCount(0);
          await action.click();
          await expect(page).toHaveURL(
            new URL(href, fixture.origin).toString(),
          );
        }
      }
    },
    { accountIndex: 0, calendarTokenCreated: false },
  );
});

test("overview.personal-next-action-page", { tag: "@Overview/Web" }, async ({
  page,
  calendar: fixture,
  calendarRun,
}) => {
  await calendarRun(
    async () => {
      await signIn(page, fixture);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(overviewUrl());
        const schedule = page.locator("[data-home-panel=schedule]");
        await expect(schedule.locator(".record-title").first()).toHaveText(
          String(fixture.course.nameEn),
        );
        await expect(page.locator("[data-overview-sections]")).toHaveAttribute(
          "aria-busy",
          "false",
        );
        await expect(
          schedule.locator('a[href*="calendarDay=2026-04-29"]'),
        ).toBeVisible();
        await expect(page.getByTestId("home-directory")).toHaveCount(0);
        await expect(page.getByTestId("home-section-search")).toHaveAttribute(
          "href",
          "/catalog/sections",
        );
        await expect(
          page
            .getByTestId("home-personal-overview")
            .locator('a[href="/catalog/teachers"]'),
        ).toHaveCount(0);
        await expect(
          page
            .getByTestId("home-personal-overview")
            .locator('a[href="/catalog/courses"]'),
        ).toHaveCount(0);
      }
    },
    { accountIndex: 0, calendarTokenCreated: false },
  );
});

test("overview.workspace-card-disambiguation", {
  tag: "@Overview/Web",
}, async ({ page, calendar: fixture, calendarRun, calendarDb }) => {
  const extra = await calendarDb(async (db) => {
    const campuses = [];
    const rooms = [];
    for (const [index, label] of ["North", "South"].entries()) {
      const campus = await db.campus.create({
        data: {
          jwId: fixture.section.jwId + 50 + index,
          nameCn: `${label}校区`,
          nameEn: `${label} campus`,
        },
      });
      campuses.push(campus);
      const building = await db.building.create({
        data: {
          jwId: fixture.section.jwId + 52 + index,
          nameCn: `${label}教学楼`,
          nameEn: `${label} building`,
          code: `${fixture.course.code}-${index}`,
          campusId: campus.id,
        },
      });
      rooms.push(
        await db.room.create({
          data: {
            jwId: fixture.section.jwId + 54 + index,
            nameCn: `${label}教室`,
            nameEn: `${label} room`,
            code: `${fixture.course.code}-${index}`,
            virtual: false,
            seats: 10,
            seatsForSection: 10,
            buildingId: building.id,
          },
        }),
      );
    }
    await db.schedule.updateMany({
      where: { sectionId: fixture.section.id },
      data: { roomId: rooms[0].id, customPlace: null },
    });
    const section = await db.section.create({
      data: {
        jwId: fixture.section.jwId + 56,
        code: `${fixture.course.code}.02`,
        courseId: fixture.course.id,
        semesterId: fixture.section.semesterId,
      },
    });
    await db.userSectionSubscription.create({
      data: { userId: fixture.users[0].id, sectionId: section.id },
    });
    const group = await db.scheduleGroup.create({
      data: {
        jwId: fixture.section.jwId + 57,
        sectionId: section.id,
        no: 1,
        limitCount: 10,
        stdCount: 1,
        actualPeriods: 2,
        isDefault: true,
      },
    });
    await db.schedule.create({
      data: {
        sectionId: section.id,
        scheduleGroupId: group.id,
        date: new Date(`${fixture.date}T00:00:00Z`),
        weekday: 3,
        startTime: 1000,
        endTime: 1100,
        startUnit: 3,
        endUnit: 4,
        weekIndex: 8,
        periods: 2,
        roomId: rooms[1].id,
      },
    });
    await db.todo.update({
      where: { id: fixture.todo.id },
      data: { priority: "high" },
    });
    await db.todo.create({
      data: {
        userId: fixture.users[0].id,
        title: fixture.todo.title,
        priority: "low",
        dueAt: new Date(`${fixture.date}T16:00:00+08:00`),
      },
    });
    return { campuses, section };
  });
  await calendarRun(
    async () => {
      await signIn(page, fixture);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const [time, section, campus] of [
          ["09:30", fixture.section, extra.campuses[0]],
          ["10:30", extra.section, extra.campuses[1]],
        ] as const) {
          await page.goto(overviewUrl(time));
          const timeline = page.locator("[data-agenda-view]");
          const course = timeline.locator(
            `a[href="/catalog/sections/${section.jwId}/schedule"]`,
          );
          await expect(course).toHaveCount(1);
          await expect(course.locator(".record-title")).toHaveText(
            String(fixture.course.nameEn),
          );
          await expect(course.locator(".place")).toContainText(
            String(campus.nameEn),
          );
          const todos = timeline
            .locator('a[href="/workspace/todos"]')
            .filter({ hasText: fixture.todo.title });
          await expect(todos).toHaveCount(2);
          await expect(todos.locator(".when")).toHaveText(["15:00", "16:00"]);
        }
      }
    },
    { accountIndex: 0, calendarTokenCreated: false },
  );
});
