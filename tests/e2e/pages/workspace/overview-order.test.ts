import { expect } from "@playwright/test";
import { gotoAndWaitForReady } from "../../utils/page-ready";
import { test } from "../../utils/personal-preferences-fixture";

test("overview.card-order", { tag: "@Overview/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
}) => {
  const overviewUrl = "/?snapshotAt=2026-09-28T09%3A30%3A00%2B08%3A00";
  const actor = await preferenceFlow.prepare(async () => {
    const actor = await isolatedWorker.createActor();
    await isolatedWorker.database.owner.$transaction(async (db) => {
      const section = await db.section.create({
        data: {
          jwId: 1,
          code: "OVERVIEW.01",
          course: {
            create: {
              jwId: 1,
              code: "OVERVIEW",
              nameCn: "总览布局课程",
              nameEn: "Overview layout course",
            },
          },
          semester: {
            create: {
              jwId: 1,
              code: "2026-autumn",
              nameCn: "2026年秋季学期",
              startDate: new Date("2026-08-31T00:00:00Z"),
              endDate: new Date("2027-01-31T00:00:00Z"),
            },
          },
          sectionSubscriptions: { create: { userId: actor.id } },
        },
      });
      const group = await db.scheduleGroup.create({
        data: {
          jwId: 1,
          sectionId: section.id,
          no: 1,
          limitCount: 20,
          stdCount: 1,
          actualPeriods: 2,
          isDefault: true,
        },
      });
      await db.schedule.create({
        data: {
          sectionId: section.id,
          scheduleGroupId: group.id,
          date: new Date("2026-09-28T00:00:00Z"),
          weekday: 1,
          startTime: 900,
          endTime: 1000,
          startUnit: 1,
          endUnit: 2,
          weekIndex: 5,
          periods: 2,
        },
      });
      await db.homework.create({
        data: {
          sectionId: section.id,
          createdById: actor.id,
          title: "Overview assignment",
          submissionDueAt: new Date("2026-09-28T18:00:00+08:00"),
        },
      });
      await db.exam.create({
        data: {
          jwId: 1,
          sectionId: section.id,
          examDate: new Date("2026-09-29T00:00:00Z"),
          startTime: 1300,
          endTime: 1400,
          examType: 1,
          examTakeCount: 1,
        },
      });
      await db.todo.createMany({
        data: [
          {
            title: "Overview overdue task",
            dueAt: "2026-09-27T18:00:00+08:00",
          },
          {
            title: "Overview today task",
            dueAt: "2026-09-28T18:00:00+08:00",
          },
          {
            title: "Overview future task",
            dueAt: "2026-09-30T18:00:00+08:00",
          },
        ].map((todo) => ({ ...todo, userId: actor.id, priority: "high" })),
      });
      await db.workspaceLinkPin.create({
        data: { userId: actor.id, slug: "jw" },
      });
    });
    await page.context().addCookies([actor.cookie]);
    return actor;
  });
  await preferenceFlow.run(async () => {
    const session = await page.request.get("/api/auth/get-session");
    expect(session.status()).toBe(200);
    expect((await session.json()).user.id).toBe(actor.id);
    await gotoAndWaitForReady(page, overviewUrl);
    await expect(page.locator("[data-home-panel=schedule]")).toBeVisible();
    for (const locale of ["zh-cn", "en-us"]) {
      const response = await page.request.post("/api/account/preferences", {
        data: { locale },
      });
      expect(response.status()).toBe(200);
      await gotoAndWaitForReady(page, overviewUrl);
      const courseName =
        locale === "zh-cn" ? "总览布局课程" : "Overview layout course";
      await expect(page.locator("[data-home-panel=schedule]")).toContainText(
        courseName,
      );
      const schedule = page.locator("[data-home-panel=schedule]");
      for (const title of ["Overview today task", "Overview assignment"])
        await expect(schedule.getByText(title, { exact: true })).toBeVisible();
      for (const title of ["Overview overdue task", "Overview future task"])
        await expect(schedule.getByText(title, { exact: true })).toHaveCount(0);
      const shortcuts = page.locator("[data-home-panel=shortcuts]");
      await expect(
        shortcuts.locator('a[href="/api/catalog/links/resolve?slug=jw"]'),
      ).toBeVisible();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        const panels = page
          .getByTestId("home-daily-columns")
          .locator("[data-home-panel]");
        await expect(panels).toHaveCount(6);
        const boxes = await panels.evaluateAll((nodes) =>
          nodes.map((el) => el.getBoundingClientRect().toJSON()),
        );
        expect(boxes[1].y).toBeGreaterThanOrEqual(boxes[0].bottom);
        if (width >= 1024)
          expect(boxes[3].x).toBeGreaterThanOrEqual(boxes[0].right);
        else
          for (let i = 1; i < boxes.length; i++)
            expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
    }
  });
});

test("overview.omit-empty-bands", { tag: "@Overview/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
}) => {
  await preferenceFlow.prepare(async () => {
    const actor = await isolatedWorker.createActor();
    await page.context().addCookies([actor.cookie]);
  });
  await preferenceFlow.run(async () => {
    for (const locale of ["zh-cn", "en-us"]) {
      const response = await page.request.post("/api/account/preferences", {
        data: { locale },
      });
      expect(response.status()).toBe(200);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await gotoAndWaitForReady(
          page,
          "/?snapshotAt=2026-09-28T09%3A30%3A00%2B08%3A00",
        );
        const focus = page.locator("[data-home-panel=schedule]");
        await expect(focus.getByRole("status")).toHaveCount(0);
        await expect(focus).toContainText(
          locale === "en-us" ? "No items scheduled today" : "今天暂无安排",
        );
        await expect(focus.locator("[data-agenda-view] li")).toHaveCount(0);
        await expect(
          focus.locator('a[href*="/workspace/calendar"]'),
        ).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        ).toBe(true);
      }
    }
  });
});
