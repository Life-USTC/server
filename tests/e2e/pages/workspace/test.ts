/**
 * E2E tests for the Workspace Home Page (`/`)
 *
 * ## Data Represented
 * - **Public (unauthenticated):** A lightweight catalog entry at `/`, with bus
 *   and links exposed as independent public routes.
 * - **Authenticated:** Task destinations are direct links in the "Workspace"
 *   group. Catalog and campus destinations use the same "Catalog" / "Campus"
 *   groups as the guest sidebar.
 *
 * ## UI/UX Elements
 * - Sidebar navigation with collapsible groups
 * - User menu visible when authenticated; sign-in CTA when not
 *
 * ## Edge Cases
 * - Recognized legacy `?tab=` values permanently redirect to semantic routes.
 * - Invalid `?tab=` values do not select another public resource.
 */
import { expect } from "@playwright/test";
import { formatSemesterName } from "@/lib/text/format-semester-name";
import { DEV_SEED } from "../../utils/dev-seed";
import { test } from "../../utils/homework-fixture";
import {
  appSidebar,
  expandDaySidebarGroup,
  sidebarNavigationLink,
} from "../../utils/locators";
import { expectNavigationCount } from "../../utils/navigation-count";
import { observeAction } from "../../utils/observed-action";
import { gotoAndWaitForReady } from "../../utils/page-ready";

test.describe("仪表盘", () => {
  test.describe.configure({ mode: "parallel" });

  test("登录后首页显示总览、所有标签和独立数据", { tag: "@Site/Web" }, async ({
    page,
    homeworkStates,
    academicDb,
    homeworkRun,
  }) => {
    await academicDb((db) =>
      db.homework.update({
        where: { id: homeworkStates[0].id },
        data: { submissionDueAt: new Date() },
      }),
    );
    await homeworkRun(
      async () => {
        await page.setViewportSize({ width: 1280, height: 720 });
        await gotoAndWaitForReady(page, "/");

        await expect(page).toHaveURL(/\/(?:\?.*)?$/);
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: /^(总览|Overview)$/,
          }),
        ).toHaveCount(1);
        await expect(
          page.getByRole("main", { name: /^(总览|Overview)$/ }),
        ).toHaveCount(1);
        await expect(page).toHaveTitle(/^(总览|Overview) - Life@USTC$/);
        await expect(page.locator("#app-user-menu")).toBeVisible();

        // Task-oriented workspace destinations are directly reachable.
        await expandDaySidebarGroup(page);
        await expect(
          sidebarNavigationLink(page, /^(作业|Homework)$/i),
        ).toBeVisible();
        await expect(page.getByTestId("workspace-sidebar-back")).toHaveCount(0);
        await expect(
          page.locator("nav[data-shell-navigation]"),
        ).toHaveAttribute("data-shell-navigation-view", "root");
        await expect(
          sidebarNavigationLink(page, /^(日历|Calendar)$/i),
        ).toBeVisible();
        await page
          .locator("nav[data-shell-navigation]")
          .locator('[data-navigation-depth="0"][href="/"]')
          .click();
        await expect(
          page.locator("nav[data-shell-navigation]"),
        ).toHaveAttribute("data-shell-navigation-view", "root");
        await expect(
          appSidebar(page).locator('a[data-navigation-depth="0"][href="/"]'),
        ).toHaveAttribute("aria-current", "page");
        await expect(
          appSidebar(page).getByRole("link", {
            name: "Life@USTC",
            exact: true,
          }),
        ).toHaveAttribute("href", "/");

        const todayTitle = page
          .getByText(homeworkStates[0].title, { exact: true })
          .filter({ visible: true })
          .first();
        await expect(todayTitle).toBeVisible();
        await expect
          .poll(async () => (await todayTitle.boundingBox())?.width ?? 0)
          .toBeGreaterThan(80);
        await expect
          .poll(
            async () =>
              (await todayTitle.boundingBox())?.height ??
              Number.POSITIVE_INFINITY,
          )
          .toBeLessThan(48);
        await expect(
          page.locator('a[href^="/api/catalog/links/resolve?slug="]'),
        ).toHaveCount(DEV_SEED.catalogLinks.overviewLimit);
        await expect(page.locator("vite-error-overlay")).toHaveCount(0);
      },
      { calendarMessages: [], calendarTokenCreated: false },
    );
  });

  test("可通过侧边栏导航到作业标签", { tag: "@Site/Web" }, async ({
    page,
    account: _account,
    homeworkRun,
  }) => {
    await homeworkRun(
      async () => {
        await gotoAndWaitForReady(page, "/");
        await expandDaySidebarGroup(page);

        const homeworksTab = sidebarNavigationLink(page, /^(作业|Homework)$/i);
        await expect(homeworksTab).toBeVisible();
        await homeworksTab.click();

        await expect(page).toHaveURL(/\/workspace\/homeworks(?:\?.*)?$/);
      },
      { calendarMessages: [], calendarTokenCreated: false },
    );
  });

  test("navigation badges retain the bootstrap counts across catalog navigation", {
    tag: "@Site/Web",
  }, async ({
    page,
    account,
    academic,
    academicDb,
    homeworkStates: _homeworkStates,
    homeworkRun,
  }) => {
    // Arrange an existing credential before the effect observer; require its exact preservation.
    const presetCalendarToken = crypto.randomUUID().replaceAll("-", "");
    await academicDb((db) =>
      db.user.update({
        where: { id: account.id },
        data: { calendarFeedToken: presetCalendarToken },
      }),
    );
    await homeworkRun(
      async () => {
        await page.setViewportSize({ width: 1280, height: 720 });
        let bootstrapRequestCount = 0;
        page.on("request", (request) => {
          if (
            new URL(request.url()).pathname === "/_internal/shell-bootstrap"
          ) {
            bootstrapRequestCount += 1;
          }
        });
        await gotoAndWaitForReady(page, "/workspace/homeworks");
        expect(bootstrapRequestCount).toBe(0);

        const bootstrapResponse = await observeAction(
          () =>
            page.waitForResponse(
              (response) =>
                new URL(response.url()).pathname ===
                  "/_internal/shell-bootstrap" &&
                response.request().method() === "GET",
            ),
          async () => {
            await gotoAndWaitForReady(
              page,
              `/catalog/courses?search=${academic.course.code}`,
            );
          },
        );
        expect(bootstrapRequestCount).toBe(1);
        expect(bootstrapResponse.status()).toBe(200);
        expect(bootstrapResponse.headers()["cache-control"]).toBe(
          "private, no-store",
        );

        const payload = (await bootstrapResponse.json()) as {
          navigation: {
            calendarItemsCount: number;
            examsCount: number;
            pendingHomeworksCount: number;
            pendingTodosCount: number;
            subscribedSectionCount: number;
          };
        };
        expect(payload.navigation).toEqual({
          userId: account.id,
          unreadActivityNotificationsCount: 0,
          calendarItemsCount: 0,
          examsCount: 0,
          pendingHomeworksCount: 1,
          pendingTodosCount: 0,
          subscribedSectionCount: 1,
        });
        const catalogUrl = page.url();
        await page
          .locator(
            `#main-content a[href="/catalog/courses/${academic.course.jwId}"]:visible`,
          )
          .first()
          .click();
        await expect(page).toHaveURL(
          new RegExp(`/catalog/courses/${academic.course.jwId}$`),
        );
        await expect(
          page.locator("#app-user-menu").getByRole("button"),
        ).toHaveAttribute("title", account.name ?? "");
        await page.goBack();
        await expect(page).toHaveURL(catalogUrl);
        await page.goBack();
        await expect(page).toHaveURL(/\/workspace\/homeworks$/);
        await expandDaySidebarGroup(page);

        for (const [path, label, count, unit] of [
          [
            "homeworks",
            /^(作业|Homework)$/i,
            payload.navigation.pendingHomeworksCount,
            /pending|未完成/,
          ],
          [
            "todos",
            /^(待办|Todos?)$/i,
            payload.navigation.pendingTodosCount,
            /pending|未完成/,
          ],
          [
            "exams",
            /^(考试|Exams?)$/i,
            payload.navigation.examsCount,
            /exams|考试/,
          ],
          [
            "subscriptions",
            /^(班级订阅|Section subscriptions)$/i,
            payload.navigation.subscribedSectionCount,
            /subscribed|已订阅/,
          ],
        ] as const) {
          await expect(sidebarNavigationLink(page, label)).toHaveAttribute(
            "href",
            `/workspace/${path}`,
          );
          await expectNavigationCount(
            appSidebar(page),
            `/workspace/${path}`,
            count,
            unit,
          );
        }
        expect(
          bootstrapResponse.headers()["cloudflare-cdn-cache-control"],
        ).toBe("no-store");
        await expect(page.getByTestId("workspace-sidebar-back")).toHaveCount(0);
        await expect(
          page.locator("nav[data-shell-navigation]"),
        ).toHaveAttribute("data-shell-navigation-view", "root");
        await page
          .locator("nav[data-shell-navigation]")
          .locator(
            '[data-slot="sidebar-content"] a[href="/workspace/calendar"]',
          )
          .click();
        await expect(page).toHaveURL(/\/workspace\/calendar$/);
        await expect(
          page.locator("nav[data-shell-navigation]").first(),
        ).toHaveAttribute("data-shell-navigation-view", "root");
        await expectNavigationCount(
          appSidebar(page),
          "/workspace/calendar",
          payload.navigation.calendarItemsCount,
          /items|汇总项/,
        );
        expect(bootstrapRequestCount).toBe(1);
      },
      {
        calendarMessages: [],
        calendarTokenCreated: false,
        presetCalendarToken,
      },
    );
  });

  test("仪表盘路径别名渲染匹配的标签", { tag: "@Site/Web" }, async ({
    page,
    academic: _academic,
    homeworkRun,
  }) => {
    await homeworkRun(
      async () => {
        await gotoAndWaitForReady(page, "/catalog/links");
        const linksWorkspaceTab = sidebarNavigationLink(
          page,
          /^(网站|Websites)$/i,
        );
        await expect(linksWorkspaceTab).toBeVisible();
        await expect(linksWorkspaceTab).toHaveAttribute("aria-current", "page");
        await expect(
          page.getByRole("searchbox", {
            name: /搜索网站名称、描述或域名|Search by name, description, or domain/i,
          }),
        ).toBeVisible();

        await gotoAndWaitForReady(page, "/workspace/homeworks");
        const homeworksWorkspaceTab = sidebarNavigationLink(
          page,
          /^(作业|Homework)$/i,
        );
        await expect(homeworksWorkspaceTab).toBeVisible();
        await expect(homeworksWorkspaceTab).toHaveAttribute(
          "aria-current",
          "page",
        );

        await gotoAndWaitForReady(page, "/workspace/subscriptions");
        await expect(page).toHaveURL(/\/workspace\/subscriptions(?:\?.*)?$/);
        await expect(
          appSidebar(page).getByRole("link", {
            name: /^(班级订阅|Section subscriptions)$/i,
          }),
        ).toBeVisible();
        await expect(
          page
            .getByText(DEV_SEED.semesterNameCn)
            .or(
              page.getByText(
                formatSemesterName("en-us", DEV_SEED.semesterNameCn),
              ),
            )
            .first(),
        ).toBeVisible();
      },
      { calendarMessages: [], calendarTokenCreated: true },
    );
  });

  test("ui.workspace-mobile-priority-1", { tag: "@Site/Web" }, async ({
    page,
    homeworkStates: _homeworkStates,
    homeworkRun,
  }) => {
    await homeworkRun(
      async () => {
        await page.setViewportSize({ height: 844, width: 390 });
        await gotoAndWaitForReady(page, "/");

        const focus = page.locator("[data-home-panel=schedule]");
        const links = page.locator("[data-home-panel=shortcuts]");
        await expect(focus).toBeVisible();
        await expect(
          focus.getByText(/今日安排|Today.s schedule/i),
        ).toBeVisible();
        await expect(links).toBeVisible();

        const focusBox = await focus.boundingBox();
        const linksBox = await links.boundingBox();
        expect(focusBox?.y).toBeLessThan(linksBox?.y ?? 0);
        expect(focusBox?.y).toBeLessThan(844);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        ).toBe(true);
      },
      { calendarMessages: [], calendarTokenCreated: false },
    );
  });

  test("中文总览按需显示纵向内容", { tag: "@Site/Web" }, async ({
    page,
    homeworkStates: _homeworkStates,
    homeworkRun,
  }) => {
    await homeworkRun(
      async () => {
        await gotoAndWaitForReady(page, "/workspace/overview");
        const localeResponse = await page.request.post(
          "/api/account/preferences",
          {
            data: { locale: "zh-cn" },
          },
        );
        expect(localeResponse.status()).toBe(200);
        await localeResponse.body();
        await gotoAndWaitForReady(page, "/workspace/overview");
        await expect(page.locator("html")).toHaveAttribute("lang", "zh-cn");

        await expect(page.getByTestId("workspace-overview-week")).toHaveCount(
          0,
        );
        await expect(page.locator("[data-home-panel=schedule]")).toBeVisible();
        await expect(
          page
            .locator("[data-home-panel=schedule]")
            .getByRole("heading", { name: "今日安排" }),
        ).toBeVisible();
      },
      { calendarMessages: [], calendarTokenCreated: false },
    );
  });
});
