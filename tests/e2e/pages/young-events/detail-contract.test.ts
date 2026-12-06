import { expect, type Page } from "@playwright/test";
import type {
  Prisma,
  YoungEvent,
} from "../../../../src/generated/prisma-node/client";
import type { TestPrismaClient } from "../../../shared/prisma";
import { gotoAndWaitForReady } from "../../utils/page-ready";
import { test } from "../../utils/personal-preferences-fixture";

async function expectEventReadState(
  db: TestPrismaClient,
  events: YoungEvent[],
) {
  expect(await db.youngEvent.findMany({ orderBy: { id: "asc" } })).toEqual(
    events,
  );
  expect(await db.youngOrganizer.findMany()).toEqual([]);
  expect(await db.user.findMany()).toEqual([]);
  expect(await db.session.findMany()).toEqual([]);
  expect(await db.userYoungEventSubscription.findMany()).toEqual([]);
  expect(await db.userYoungOrganizerSubscription.findMany()).toEqual([]);
  expect(await db.youngNotification.findMany()).toEqual([]);
  expect(await db.auditLog.findMany()).toEqual([]);
}

async function withEvent(
  page: Page,
  db: TestPrismaClient,
  events: YoungEvent[],
  data: Partial<Prisma.YoungEventCreateInput>,
  run: (youngId: string) => Promise<void>,
) {
  const youngId = `detail-contract-${crypto.randomUUID()}`;
  const event = await db.youngEvent.create({
    data: { youngId, name: youngId, isActive: true, rawJson: {}, ...data },
  });
  events.push(event);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoAndWaitForReady(page, `/catalog/young-events/${youngId}`);
    await run(youngId);
  }
}

test("young-event.web-organization-members-and-series", {
  tag: "@Young/Web",
}, async ({ page, isolatedWorker, preferenceFlow, run }) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const seriesId = `series-${crypto.randomUUID()}`;
    const combined = "First association，Second association";
    const first = "First association、Lab";
    await preferenceFlow.prepare(async () => {
      const legacy = await db.youngOrganizer.create({
        data: { name: combined, normalizedName: combined.toLowerCase() },
      });
      const series = await db.youngEvent.create({
        data: {
          youngId: seriesId,
          name: "Weekly practice series",
          categoryCode: "1",
          department: "Stale chapter label",
          departmentId: "legacy-chapter",
          endAt: new Date("2026-03-26T08:00:00Z"),
          organizer: combined,
          organizerId: legacy.id,
          isActive: false,
          rawJson: { pid: "-1" },
        },
      });
      for (const [sourceId, name, role] of [
        ["chapter", "Local chapter fixture", "organizing_unit"],
        ["first", first, "organizer"],
        ["second", "Second association", "organizer"],
        ["sponsor", "Sponsor only", "sponsor"],
      ]) {
        await db.youngOrganization.create({
          data: {
            sourceId,
            name,
            nameObservedAt: new Date("2026-01-01T00:00:00Z"),
            ...(sourceId === "second"
              ? { nameSourceYoungId: `${seriesId}-first` }
              : { nameSourceSha256: "a".repeat(64) }),
          },
        });
        await db.youngEventOrganizationMember.create({
          data: { eventId: series.id, role, organizationSourceId: sourceId },
        });
      }
      await db.youngEventOrganizationMember.create({
        data: {
          eventId: series.id,
          role: "sponsor",
          organizationSourceId: "second",
        },
      });
      await db.youngEvent.createMany({
        data: [
          {
            youngId: `${seriesId}-second`,
            name: "Later practice",
            location: "GH305",
            startAt: new Date("2026-03-25T08:00:00Z"),
            isActive: false,
            rawJson: { pid: seriesId },
          },
          {
            youngId: `${seriesId}-first`,
            name: "Earlier practice",
            department: "Second association",
            departmentId: "second",
            location: "GH304",
            startAt: new Date("2026-03-18T08:00:00Z"),
            isActive: false,
            rawJson: { pid: seriesId },
          },
          {
            youngId: `${seriesId}-other`,
            name: "Earlier practice",
            isActive: false,
            rawJson: { pid: "-1" },
          },
        ],
      });
    });
    const href = `/catalog/young-events/${seriesId}`;
    await gotoAndWaitForReady(page, href);
    const overview = page.getByTestId("young-event-overview");
    await expect(overview.locator("dd").first()).toHaveText(
      "Local chapter fixture",
    );
    await expect(
      overview.getByRole("link", { name: "Sponsor only" }),
    ).toBeVisible();
    await expect(overview.getByText(combined)).toHaveCount(0);
    const earlier = page.getByRole("link", { name: "Earlier practice" });
    const later = page.getByRole("link", { name: "Later practice" });
    await expect(earlier).toHaveAttribute("href", `${href}-first`);
    await expect(later).toHaveAttribute("href", `${href}-second`);
    await expect(page.getByText("GH304", { exact: true })).toBeVisible();
    await earlier.click();
    await expect(
      page.getByRole("link", { name: "Weekly practice series" }),
    ).toHaveAttribute("href", href);
    for (const organizer of [
      first,
      "Second association",
      "Sponsor only",
      "Local chapter fixture",
    ]) {
      await gotoAndWaitForReady(page, href);
      await overview.getByRole("link", { name: organizer }).first().click();
      await expect(
        page
          .getByTestId("young-list-metadata")
          .filter({ hasText: "Local chapter fixture", visible: true })
          .first(),
      ).toBeVisible();
      await expect(
        page.locator(`a[href="${href}"]:visible`).first(),
      ).toBeVisible();
    }
    await gotoAndWaitForReady(
      page,
      "/catalog/young-events/organizers?search=association",
    );
    await expect(page.getByText(combined, { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: first }).filter({ visible: true }),
    ).toHaveCount(1);
    const second = page
      .getByRole("row")
      .filter({
        has: page.getByRole("link", { name: "Second association" }),
      })
      .filter({ visible: true });
    await expect(second).toHaveCount(1);
    await expect(second.getByRole("cell").last()).toHaveText("1");
  });
});

test("young-event.display-known-values", { tag: "@Young/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
  run,
}) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const events: YoungEvent[] = [];
    await preferenceFlow.run(async () => {
      await withEvent(
        page,
        db,
        events,
        {
          requiresSignupInfo: true,
          allowedAttachmentTypes: ["pdf", "docx"],
          isOnline: true,
          onlineMeetingInfo: "800-414-186",
          externalSponsor: "External sponsor fixture",
        },
        async () => {
          // The detail page presents identity, facts, signup CTA and subscribe;
          // upstream registration fields stay out of the rendered page.
          const banner = page.getByTestId("young-event-banner");
          await expect(banner.getByRole("heading", { level: 1 })).toBeVisible();
          await expect(banner.getByTestId("young-event-signup")).toBeVisible();
          await expect(
            banner.getByTestId("young-event-signup"),
          ).toHaveAttribute("href", "https://young.ustc.edu.cn");
          await expect(
            banner.getByRole("button", {
              name: /^(订阅活动|Subscribe to event)$/,
            }),
          ).toBeVisible();
          await expect(
            page.getByText("800-414-186", { exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByText("PDF, DOCX", { exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByText("External sponsor fixture", { exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByText(
              /报名时需填写补充信息|Additional information required at registration/,
            ),
          ).toHaveCount(0);
        },
      );
    });
    await expectEventReadState(db, events);
  });
});

test("young-event.online-option-uncertainty", { tag: "@Young/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
  run,
}) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const events: YoungEvent[] = [];
    await preferenceFlow.run(async () => {
      for (const isOnline of [true, false, null]) {
        await withEvent(page, db, events, { isOnline }, async () => {
          const online = page.getByText(
            /^(提供线上会议|Online meeting available)$/,
          );
          if (isOnline === true) await expect(online).toBeVisible();
          else await expect(online).toHaveCount(0);
          await expect(
            page.getByText(/^(线下活动|In-person event)$/),
          ).toHaveCount(0);
        });
      }
    });
    await expectEventReadState(db, events);
  });
});

test("young-event.scope-uncertainty", { tag: "@Young/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
  run,
}) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const events: YoungEvent[] = [];
    await preferenceFlow.run(async () => {
      await withEvent(
        page,
        db,
        events,
        {
          signupScopeCode: "unrecognized-scope-99",
          signupDepartmentIds: ["opaque-department"],
        },
        async () => {
          await expect(
            page.getByText(
              /报名资格与面向范围请以第二课堂平台为准|Check the Second Classroom platform for eligibility/,
            ),
          ).toHaveCount(0);
          await expect(
            page.getByText("unrecognized-scope-99", { exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByText("opaque-department", { exact: true }),
          ).toHaveCount(0);
          await expect(
            page.getByText(
              /^(所有学生均可报名|All students are eligible|仅本院学生|Department members only)$/,
            ),
          ).toHaveCount(0);
        },
      );
    });
    await expectEventReadState(db, events);
  });
});

test("young-event.partial-time-uncertainty", { tag: "@Young/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
  run,
}) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const events: YoungEvent[] = [];
    await preferenceFlow.run(async () => {
      for (const endpoint of ["startAt", "endAt"] as const) {
        await withEvent(
          page,
          db,
          events,
          { [endpoint]: new Date("2035-09-24T00:30:00Z") },
          async () => {
            await expect(
              page.getByTestId("young-event-overview"),
            ).toBeVisible();
            await expect(page.getByText("Invalid Date")).toHaveCount(0);
          },
        );
      }
    });
    await expectEventReadState(db, events);
  });
});

test("young-event.occupancy-uncertainty", { tag: "@Young/Web" }, async ({
  page,
  isolatedWorker,
  preferenceFlow,
  run,
}) => {
  await run(async () => {
    const db = isolatedWorker.database.owner;
    const events: YoungEvent[] = [];
    await preferenceFlow.run(async () => {
      for (const appliedCount of [null, 0]) {
        await withEvent(
          page,
          db,
          events,
          { appliedCount, capacity: 20 },
          async (youngId) => {
            await expect(
              page
                .locator("dt")
                .filter({ hasText: /^(已报名|Applied|Registered)$/ }),
            ).toHaveCount(0);
            await gotoAndWaitForReady(
              page,
              `/catalog/young-events?search=${encodeURIComponent(youngId)}`,
            );
            await expect(
              page.locator(`a[href*="${youngId}"]:visible`).first(),
            ).toBeVisible();
            if ((page.viewportSize()?.width ?? 0) >= 1024) {
              await expect(
                page.getByRole("cell", {
                  name:
                    appliedCount == null
                      ? /未提供 \/ 20|Not provided \/ 20/
                      : /^0 \/ 20$/,
                }),
              ).toBeVisible();
            }
            if (appliedCount == null)
              await expect(page.locator("main")).not.toContainText("0 / 20");
          },
        );
      }
    });
    await expectEventReadState(db, events);
  });
});
