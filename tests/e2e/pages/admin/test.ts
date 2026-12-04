/**
 * E2E tests for /admin — Admin entry + primary navigation
 *
 * ## Features
 * - Admin-only: unauthenticated → /account/sign-in, non-admin → 403
 * - /admin redirects to /admin/users
 * - Admin tools and moderation queues occupy their own flat navigation levels
 */
import { expect } from "@playwright/test";
import { test as adminTest, adminWriteChecks } from "../../utils/admin-fixture";
import { expectRequiresSignIn } from "../../utils/auth";
import { observeAction } from "../../utils/observed-action";
import { gotoAndWaitForReady, waitForUiSettled } from "../../utils/page-ready";

const test = adminTest.extend<{
  records: { user: string; comment: string; oauth: string; bus: string };
}>({
  records: async ({ isolatedWorker, admin: _admin, run }, use) => {
    const records = await run(() =>
      isolatedWorker.database.owner.$transaction(async (db) => {
        const user = await db.user.create({
          data: {
            name: "Responsive managed user",
            username: "responsiveuser",
            email: "responsive@example.test",
            emailVerified: true,
          },
        });
        const course = await db.course.create({
          data: {
            jwId: 1,
            code: "RESP01",
            nameCn: "响应式审核课程",
            nameEn: "Responsive moderation course",
          },
        });
        const comment = await db.comment.create({
          data: {
            userId: user.id,
            courseId: course.id,
            body: "Responsive moderation record",
          },
        });
        await db.oAuthClient.create({
          data: {
            clientId: "responsive-client",
            name: "Responsive OAuth client",
            tokenEndpointAuthMethod: "none",
            type: "public",
            requirePKCE: true,
            scopes: ["openid"],
            redirectUris: [],
            grantTypes: ["authorization_code"],
            responseTypes: ["code"],
          },
        });
        const bus = await db.busScheduleVersion.create({
          data: {
            key: "responsive-bus",
            title: "Responsive inactive timetable",
            checksum: "responsive-bus",
            rawJson: {},
            isEnabled: false,
          },
        });
        return {
          user: user.name,
          comment: comment.body,
          oauth: "Responsive OAuth client",
          bus: bus.title,
        };
      }),
    );
    await use(records);
  },
});

function adminPrimaryNav(page: import("@playwright/test").Page) {
  return page.getByRole("navigation", {
    name: /^(管理后台|Admin|内容审核|Moderation)$/i,
  });
}

test("/admin 未登录重定向到登录页", { tag: "@Admin/Web" }, async ({ page }) => {
  await expectRequiresSignIn(page, "/admin", {
    providers: ["ustc", "github", "google"],
  });
});

test("/admin 普通用户访问返回 403", { tag: "@Admin/Web" }, async ({
  pageRun,
  page,
  account: _account,
}) => {
  await pageRun(
    async () => {
      await gotoAndWaitForReady(page, "/admin");
      await expect(page.locator("h1")).toHaveText("403");
    },
    async () => {
      throw new Error("Read-only authorization case submitted a browser write");
    },
  );
});

test("/admin 重定向到用户管理", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  admin: _admin,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await gotoAndWaitForReady(page, "/admin");
        await expect(page).toHaveURL(/\/admin\/users(?:\?.*)?$/);
        await expect(page.getByTestId("admin-workspace")).toBeVisible();
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("已移除的可观测性页面返回 404 且不出现在管理导航", {
  tag: "@Admin/Web",
}, async ({ adminFlow, run, page, admin: _admin }) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await gotoAndWaitForReady(page, "/admin/users");

        for (const path of ["/admin/analytics", "/admin/audit"] as const) {
          await expect((await page.request.get(path)).status()).toBe(404);
        }

        const navigation = adminPrimaryNav(page);
        await expect(
          navigation.locator('a[href="/admin/analytics"]'),
        ).toHaveCount(0);
        await expect(navigation.locator('a[href="/admin/audit"]')).toHaveCount(
          0,
        );
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("admin.primary-admin-navigation", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  admin: _admin,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await gotoAndWaitForReady(page, "/admin");
        await expect(page).toHaveURL(/\/admin\/users(?:\?.*)?$/);

        const paths = [
          { path: "/admin/users", name: /用户管理|User Management/i },
          { path: "/admin/moderation", name: /内容审核|Moderation/i },
          { path: "/admin/oauth", name: /OAuth|OAuth 客户端/i },
          { path: "/admin/bus", name: /校车管理|Bus Management/i },
        ] as const;

        for (const { path, name } of paths) {
          await gotoAndWaitForReady(page, path, {
            browserHealth: {},
            expectMeaningfulContent: true,
            expectNoHorizontalOverflow: true,
          });

          const navigation = adminPrimaryNav(page);
          const adminLinks = navigation.locator(
            '[data-navigation-depth="0"][href^="/admin"]',
          );
          const expectedPaths =
            path === "/admin/moderation"
              ? ["comments", "descriptions", "homeworks", "suspensions"].map(
                  (tab) => `/admin/moderation?tab=${tab}`,
                )
              : [
                  "/admin/users",
                  "/admin/moderation",
                  "/admin/oauth",
                  "/admin/bus",
                ];
          await expect(adminLinks).toHaveCount(4);
          expect(
            await adminLinks.evaluateAll((nodes) =>
              nodes.map((node) => node.getAttribute("href")).sort(),
            ),
          ).toEqual(expectedPaths.sort());
          await expect(
            navigation.locator('[data-slot="collapsible-trigger"]'),
          ).toHaveCount(0);
          const currentName =
            path === "/admin/moderation" ? /^(评论|Comments)$/ : name;
          await expect(
            navigation.getByRole("link", { name: currentName }),
          ).toHaveAttribute("aria-current", "page");
          await expect(
            navigation.locator('a[aria-current="page"]'),
          ).toHaveCount(1);
          await expect(
            page.locator("#main-content").getByRole("heading", { level: 1 }),
          ).toHaveCount(1);
        }

        await expect(page.getByTestId("admin-navigation")).toHaveCount(0);
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("/admin 主导航支持键盘切换", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  admin: _admin,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await gotoAndWaitForReady(page, "/admin/oauth");

        const navigation = adminPrimaryNav(page);
        const moderationLink = navigation.getByRole("link", {
          name: /内容审核|Moderation/i,
        });
        await expect(
          navigation.locator('a[aria-current="page"]'),
        ).toHaveAttribute("href", "/admin/oauth");
        await moderationLink.focus();
        await expect(moderationLink).toBeFocused();
        await moderationLink.press("Enter");
        await expect(page).toHaveURL(/\/admin\/moderation(?:\?.*)?$/);
        await expect(
          navigation.locator('a[aria-current="page"]'),
        ).toHaveAttribute("href", "/admin/moderation?tab=comments");
        const queues = navigation.locator('a[href^="/admin/moderation?tab="]');
        expect(
          await queues.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("href")),
          ),
        ).toEqual([
          "/admin/moderation?tab=comments",
          "/admin/moderation?tab=descriptions",
          "/admin/moderation?tab=homeworks",
          "/admin/moderation?tab=suspensions",
        ]);
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("/admin 主导航可跳转到各管理工具", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  admin: _admin,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await gotoAndWaitForReady(page, "/admin/users");

        const navigation = adminPrimaryNav(page);
        const hops = [
          {
            name: /内容审核|Moderation/i,
            url: /\/admin\/moderation(?:\?.*)?$/,
          },
          {
            name: /OAuth|OAuth 客户端/i,
            url: /\/admin\/oauth(?:\?.*)?$/,
          },
          {
            name: /校车管理|Bus Management/i,
            url: /\/admin\/bus(?:\?.*)?$/,
          },
          {
            name: /用户管理|User Management/i,
            url: /\/admin\/users(?:\?.*)?$/,
          },
        ] as const;

        for (const [index, { name, url }] of hops.entries()) {
          const link = navigation.getByRole("link", { name });
          await expect(link).toBeVisible();
          await Promise.all([page.waitForURL(url), link.click()]);
          if (index === 0) {
            await expect(
              navigation.locator('a[aria-current="page"]'),
            ).toHaveAttribute("href", "/admin/moderation?tab=comments");
            await page.getByTestId("admin-queues-sidebar-back").click();
            await expect(
              page.getByTestId("admin-queues-sidebar"),
            ).toHaveAttribute("data-shell-navigation-view", "admin");
          }
        }
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("/admin 移动端导航覆盖全部管理工具且显示当前位置", {
  tag: "@Admin/Web",
}, async ({ adminFlow, run, page, admin: _admin }) => {
  await run(() =>
    adminFlow.run(
      async () => {
        await page.setViewportSize({ width: 320, height: 568 });
        const bootstrap = await observeAction(
          () =>
            page.waitForResponse(
              (response) =>
                new URL(response.url()).pathname ===
                "/_internal/shell-bootstrap",
            ),
          () => gotoAndWaitForReady(page, "/admin/users"),
        );
        expect(bootstrap.status()).toBe(200);
        await bootstrap.body();

        const paths = [
          { path: "/admin/moderation", name: /内容审核|Moderation/i },
          { path: "/admin/oauth", name: /OAuth|OAuth 客户端/i },
          { path: "/admin/bus", name: /校车管理|Bus Management/i },
          { path: "/admin/users", name: /用户管理|User Management/i },
        ] as const;

        await expect(
          page.locator(
            '[data-shell-navigation="mobile-primary"], [data-shell-navigation="admin-mobile"]',
          ),
        ).toHaveCount(0);
        const primary = page.locator("[data-mobile-primary-navigation]");
        await expect(primary).toBeVisible();
        const language = await page.locator("html").getAttribute("lang");
        expect(["en-us", "zh-cn"]).toContain(language);
        await expect(primary.getByRole("link")).toHaveText(
          language === "en-us"
            ? ["Workspace", "Calendar", "Campus", "Activities"]
            : ["工作台", "日历", "校园", "活动"],
        );
        await expect(primary.locator("[aria-current]")).toHaveCount(0);
        for (const [index, { path, name }] of paths.entries()) {
          await page
            .locator('[data-shell-topbar] [data-sidebar="trigger"]')
            .click();
          const panel = adminPrimaryNav(page);
          if (index === 1) {
            await page.getByTestId("admin-queues-sidebar-back").click();
            await expect(
              page.getByTestId("admin-queues-sidebar"),
            ).toHaveAttribute("data-shell-navigation-view", "admin");
          }
          await expect(panel).toBeVisible();
          await expect(panel.getByRole("link", { name })).toBeVisible();
          await expect(
            panel.locator("[data-local-navigation-back]"),
          ).toHaveRole("button");
          await expect(
            panel.locator("[data-local-navigation-back]"),
          ).not.toHaveAttribute("href");
          await panel.getByRole("link", { name }).click();
          await expect(page).toHaveURL(new RegExp(`${path}(?:\\?.*)?$`));
          await waitForUiSettled(page);
          await expect(panel).toBeHidden();
          await expect(primary).toBeVisible();
          await expect(primary.locator("[aria-current]")).toHaveCount(0);
          await page
            .locator('[data-shell-topbar] [data-sidebar="trigger"]')
            .click();
          await expect(panel.locator('[aria-current="page"]')).toHaveCount(1);
          await expect(panel.locator('a[aria-current="page"]')).toHaveAttribute(
            "href",
            path === "/admin/moderation"
              ? "/admin/moderation?tab=comments"
              : path,
          );
          await page.keyboard.press("Escape");
        }
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("页面契约", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  admin: _admin,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        const response = await gotoAndWaitForReady(page, "/admin", {
          browserHealth: {},
          expectMeaningfulContent: true,
          expectNoHorizontalOverflow: true,
          uiQuality: {},
        });
        expect(response?.ok()).toBe(true);
        await expect(page).toHaveURL(/\/admin\/users(?:\?.*)?$/);
        await expect(page.locator("#main-content")).toBeVisible();
        for (const name of [
          /用户管理|User Management/i,
          /内容审核|Moderation/i,
          /OAuth|OAuth 客户端/i,
          /校车管理|Bus Management/i,
        ]) {
          await expect(page.getByRole("link", { name })).toBeVisible();
        }
      },
      {},
      adminWriteChecks([]),
    ),
  );
});

test("admin.responsive-workspace", { tag: "@Admin/Web" }, async ({
  adminFlow,
  run,
  page,
  records,
}) => {
  await run(() =>
    adminFlow.run(
      async () => {
        // Expectations are specified independently of either rendered layout.
        const entries = [
          {
            path: "/admin/users",
            mobile: "admin-users-mobile-list",
            heading: /用户管理|User Management|用户列表|Users/i,
            identity: records.user,
            actions: [/^管理用户$|^Manage User$/i],
            filters: true,
          },
          {
            path: "/admin/moderation",
            mobile: "admin-moderation-mobile-list",
            heading: /评论|Comments/i,
            identity: records.comment,
            actions: [/^管理评论$|^Manage Comment$/i],
            filters: true,
          },
          {
            path: "/admin/oauth",
            mobile: null,
            heading: /OAuth 客户端管理|OAuth Clients/i,
            identity: records.oauth,
            actions: [/^(删除|Delete): Responsive OAuth client$/i],
            filters: false,
          },
          {
            path: "/admin/bus",
            mobile: "admin-bus-mobile-list",
            heading: /校车管理|Bus Management/i,
            identity: records.bus,
            actions: [
              /^(激活版本|Activate version)$/i,
              /^(删除版本|Delete version)$/i,
            ],
            filters: false,
          },
        ];
        for (const entry of entries) {
          for (const viewport of [
            { width: 1440, height: 900 },
            { width: 390, height: 844 },
          ]) {
            const desktop = viewport.width === 1440;
            await page.setViewportSize(viewport);
            await gotoAndWaitForReady(page, entry.path, {
              browserHealth: {},
              expectMeaningfulContent: true,
              expectNoHorizontalOverflow: true,
            });
            const heading = page.getByRole("heading", {
              level: 1,
              name: entry.heading,
            });
            await expect(heading).toBeVisible();
            await expect(page.getByRole("heading", { level: 1 })).toHaveCount(
              1,
            );
            await expect(page.locator("table:visible")).toHaveCount(
              desktop ? 1 : 0,
            );
            const record = (
              desktop
                ? page.locator("tbody tr:visible")
                : entry.mobile
                  ? page.getByTestId(entry.mobile).locator('[data-slot="item"]')
                  : page.getByRole("listitem")
            ).filter({ hasText: entry.identity });
            await expect(record).toHaveCount(1);
            await expect(record).toBeVisible();
            const identity = record
              .getByText(entry.identity, { exact: true })
              .filter({ visible: true });
            await expect(identity).toBeVisible();
            await expect(record.getByRole("button")).toHaveCount(
              entry.actions.length,
            );
            for (const name of entry.actions)
              await expect(record.getByRole("button", { name })).toBeVisible();
            const titleGeometry = await heading.evaluate((node) => ({
              bottom: node.getBoundingClientRect().bottom,
              fontSize: parseFloat(getComputedStyle(node).fontSize),
            }));
            const recordGeometry = await identity.evaluate((node) => ({
              top: node.getBoundingClientRect().top,
              fontSize: parseFloat(getComputedStyle(node).fontSize),
            }));
            expect(titleGeometry.bottom).toBeLessThanOrEqual(
              recordGeometry.top,
            );
            expect(titleGeometry.fontSize).toBeGreaterThan(
              recordGeometry.fontSize,
            );
            if (entry.filters) {
              const header = page.locator(
                desktop
                  ? "thead:visible"
                  : '[data-slot="collection-header"]:visible',
              );
              const search =
                entry.path === "/admin/moderation"
                  ? page.locator("#moderation-filters").getByRole("searchbox")
                  : header.getByRole("searchbox");
              await expect(search).toBeVisible();
              const filterGeometry = await search.evaluate((node) => ({
                top: node.getBoundingClientRect().top,
                bottom: node.getBoundingClientRect().bottom,
              }));
              expect(titleGeometry.bottom).toBeLessThanOrEqual(
                filterGeometry.top,
              );
              expect(filterGeometry.bottom).toBeLessThanOrEqual(
                recordGeometry.top,
              );
            }
          }
        }
      },
      {},
      adminWriteChecks([]),
    ),
  );
});
