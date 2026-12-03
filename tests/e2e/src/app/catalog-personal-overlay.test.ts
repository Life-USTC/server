import { expect, type Request } from "@playwright/test";
import { test as searchTest } from "../../utils/catalog-search-fixture";
import { DEV_SEED } from "../../utils/dev-seed";
import { observeAction } from "../../utils/observed-action";
import { waitForUiSettled } from "../../utils/page-ready";
import {
  test as overlayTest,
  signInPrivateDebugUser,
} from "./catalog-personal-overlay-fixture";

const SECTION_URL = `/catalog/sections/${DEV_SEED.section.jwId}`;
const subscriptionLabel = /^(订阅|Subscribe|已订阅|Subscribed)$/i;

// These tests intentionally observe the unsettled public page before the
// private request finishes, so they do not use gotoAndWaitForReady.
overlayTest(
  "section public content stays readable while personal actions await the viewer",
  { tag: "@Subscription/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async (flow) => {
      await signInPrivateDebugUser(page, "/workspace");
      let release!: () => void;
      let received!: () => void;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const requested = new Promise<void>((resolve) => {
        received = resolve;
      });
      flow.onClosing(() => {
        release();
        received();
      });
      await flow.route(
        page,
        "**/_internal/catalog/sections/*/viewer*",
        async (route) => {
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          expect(response.headers()["cache-control"]).toContain("no-store");
          received();
          await blocked;
          await route.fulfill({ response });
        },
      );
      try {
        await page.goto(SECTION_URL, { waitUntil: "domcontentloaded" });
        await requested;
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(
          page.getByRole("button", { name: subscriptionLabel }),
        ).toHaveCount(0);
        await expect(page.locator('form[action="?/subscribe"]')).toHaveCount(0);
      } finally {
        release();
      }
      await flow.clearRoutes(page);
      await expect(
        page.getByRole("button", { name: subscriptionLabel }).first(),
      ).toBeVisible();
    });
  },
);

searchTest(
  "anonymous section subscription prompt does not load personal data",
  { tag: "@Subscription/Web" },
  async ({ preferenceFlow, searchSection: _searchSection, page }) => {
    await preferenceFlow.run(async () => {
      const viewerRequests: string[] = [];
      const observe = (request: Request) => {
        if (
          request.method() === "GET" &&
          new URL(request.url()).pathname ===
            `/_internal/catalog/sections/${DEV_SEED.section.jwId}/viewer`
        )
          viewerRequests.push(request.url());
      };
      page.on("request", observe);
      preferenceFlow.onClosing(() => page.off("request", observe));
      await page.goto(`${SECTION_URL}?subscribe=1`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator("[data-shell-sign-in]")).toBeVisible();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(
        dialog.getByRole("link", { name: /登录|Sign in/i }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await waitForUiSettled(page);
      expect(viewerRequests).toEqual([]);
    });
  },
);

searchTest(
  "section homework viewer failure disables personal actions and supports retry",
  { tag: "@Subscription/Web" },
  async ({ preferenceFlow, searchSection: _searchSection, page }) => {
    await preferenceFlow.run(async () => {
      let requests = 0;
      await preferenceFlow.route(
        page,
        "**/_internal/catalog/sections/*/viewer*",
        async (route) => {
          requests += 1;
          if (requests === 1) {
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ error: "unavailable" }),
            });
          } else {
            await route.continue();
          }
        },
      );
      await page.goto(`${SECTION_URL}/homework?subscribe=1`, {
        waitUntil: "domcontentloaded",
      });
      const error = page
        .getByRole("alert")
        .filter({ has: page.getByRole("button") })
        .first();
      await expect(error).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: subscriptionLabel }),
      ).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await error.getByRole("button").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(
        page.getByRole("dialog").getByRole("link", { name: /登录|Sign in/i }),
      ).toBeVisible();
      expect(requests).toBe(2);
    });
  },
);

overlayTest(
  "description editing awaits private permissions while preserving SSR content",
  { tag: "@Description/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async (flow) => {
      await signInPrivateDebugUser(page, "/workspace");
      let release!: () => void;
      let received!: () => void;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const requested = new Promise<void>((resolve) => {
        received = resolve;
      });
      flow.onClosing(() => {
        release();
        received();
      });
      await flow.route(
        page,
        "**/api/community/descriptions?**",
        async (route) => {
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          expect(response.headers()["cache-control"]).toContain("no-store");
          received();
          await blocked;
          await route.fulfill({ response });
        },
      );
      try {
        await page.goto(`/catalog/courses/${DEV_SEED.course.jwId}`, {
          waitUntil: "domcontentloaded",
        });
        await requested;
        await expect(
          page.locator("#introduction").getByRole("heading", { level: 2 }),
        ).toBeVisible();
        await expect(page.getByTestId("description-edit")).toHaveCount(0);
        await expect(page.getByTestId("description-edit-login")).toHaveCount(0);
      } finally {
        release();
      }
      await flow.clearRoutes(page);
      await expect(page.getByTestId("description-edit")).toBeVisible();
    });
  },
);

overlayTest(
  "links keep public browsing usable when personal pins fail and recover on retry",
  { tag: "@CatalogLink/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async (flow) => {
      await signInPrivateDebugUser(page, "/workspace");
      let requests = 0;
      await flow.route(
        page,
        "**/_internal/catalog/links/viewer",
        async (route) => {
          requests += 1;
          if (requests === 1) {
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ error: "unavailable" }),
            });
          } else {
            await route.continue();
          }
        },
      );
      await page.goto("/catalog/links", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("searchbox")).toBeVisible();
      await expect(
        page.locator('form[action="/api/workspace/link-pins"]'),
      ).toHaveCount(0);
      await page.getByRole("button", { name: /重试|Retry/i }).click();
      await expect(
        page.locator('form[action="/api/workspace/link-pins"]').first(),
      ).toBeAttached();
      expect(requests).toBe(2);
    });
  },
);

overlayTest(
  "bus preference read failures cannot save anonymous defaults over the account",
  { tag: "@Bus/Web" },
  async ({ page, overlay }) => {
    await overlay.run(
      { loginRedirect: "/workspace", bus: { showDepartedTrips: false } },
      async (flow) => {
        await signInPrivateDebugUser(page, "/workspace");
        let reads = 0;
        let writes = 0;
        await flow.route(
          page,
          "**/api/workspace/bus-preferences",
          async (route) => {
            if (route.request().method() !== "GET") {
              writes += 1;
              await route.continue();
              return;
            }
            reads += 1;
            if (reads === 1) {
              await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ error: "unavailable" }),
              });
            } else {
              await route.continue();
            }
          },
        );
        await page.goto("/catalog/bus", { waitUntil: "domcontentloaded" });
        const planner = page.getByTestId("bus-responsive-planner");
        await expect(planner).toBeVisible();
        const preferenceError = page.locator(
          '[data-slot="alert"][role="alert"]',
        );
        await expect(preferenceError).toBeVisible();
        const publicControl = planner
          .getByRole("button")
          .filter({ visible: true })
          .first();
        await expect(publicControl).toBeEnabled();
        await publicControl.click();
        expect(writes).toBe(0);
        await observeAction(
          () =>
            page.waitForResponse(
              (response) =>
                response.url().endsWith("/api/workspace/bus-preferences") &&
                response.status() === 200,
            ),
          () =>
            page
              .getByRole("button", { name: /重试|Retry|重新加载|Reload/i })
              .click(),
        );
        await expect(preferenceError).toHaveCount(0);
        await expect(planner).toBeVisible();
        expect(reads).toBe(2);
        expect(writes).toBe(0);
      },
    );
  },
);

/** Refresh root data through client navigation while preserving the route component. */
async function refreshIdentityOnSameRoute(
  page: import("@playwright/test").Page,
) {
  const pathname = new URL(page.url()).pathname;
  const target = pathname.startsWith("/%63atalog/")
    ? pathname.replace("/%63atalog/", "/catalog/")
    : pathname.replace("/catalog/", "/%63atalog/");
  await page.evaluate((href) => {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = "Refresh session";
    link.dataset.testid = "refresh-session";
    link.style.cssText =
      "position:fixed;top:0;right:0;z-index:99999;background:white;color:black;padding:8px";
    document.body.append(link);
  }, target);
  await page.getByTestId("refresh-session").click();
  await expect(page).toHaveURL(new RegExp(target));
  await page.getByTestId("refresh-session").evaluate((link) => link.remove());
}

overlayTest(
  "logout closes an open description editor on the same route",
  { tag: "@Description/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async () => {
      await signInPrivateDebugUser(page, "/workspace");
      await page.goto(`/catalog/courses/${DEV_SEED.course.jwId}`);
      await page.getByTestId("description-edit").click();
      await expect(
        page.getByRole("button", { name: /^(保存|Save)$/ }),
      ).toBeVisible();
      await page.context().clearCookies();
      await refreshIdentityOnSameRoute(page);
      await expect(page.getByTestId("description-edit-login")).toBeVisible();
      await expect(
        page.getByRole("button", { name: /^(保存|Save)$/ }),
      ).toHaveCount(0);
    });
  },
);

overlayTest(
  "logout discards an outstanding links overlay on the same route",
  { tag: "@CatalogLink/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async (flow) => {
      await signInPrivateDebugUser(page, "/workspace");
      let release!: () => void;
      let received!: () => void;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const requested = new Promise<void>((resolve) => {
        received = resolve;
      });
      flow.onClosing(() => {
        release();
        received();
      });
      await flow.route(
        page,
        "**/_internal/catalog/links/viewer",
        async (route) => {
          flow.expectReadCancellation(page, route.request());
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          received();
          await blocked;
          await route.fulfill({ response });
        },
      );
      try {
        await page.goto("/catalog/links", { waitUntil: "domcontentloaded" });
        await requested;
        await page.context().clearCookies();
        await refreshIdentityOnSameRoute(page);
        await expect(page.getByRole("searchbox")).toBeVisible();
      } finally {
        release();
      }
      await flow.clearRoutes(page);
      await expect(
        page.locator('form[action="/api/workspace/link-pins"]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: /登录|Sign in/i }).first(),
      ).toBeVisible();
    });
  },
);

overlayTest(
  "logout clears section private controls on the same route",
  { tag: "@Subscription/Web" },
  async ({ page, overlay }) => {
    await overlay.run({ loginRedirect: "/workspace" }, async () => {
      await signInPrivateDebugUser(page, "/workspace");
      await page.goto(SECTION_URL);
      await expect(
        page.getByRole("button", { name: subscriptionLabel }).first(),
      ).toBeVisible();
      await page.context().clearCookies();
      await refreshIdentityOnSameRoute(page);
      await expect(page.locator('form[action="?/unsubscribe"]')).toHaveCount(0);
      await page
        .getByRole("button", { name: subscriptionLabel })
        .first()
        .click();
      await expect(
        page.getByRole("dialog").getByRole("link", { name: /登录|Sign in/i }),
      ).toBeVisible();
    });
  },
);

overlayTest(
  "logout resets the bus planner's account preferences",
  { tag: "@Bus/Web" },
  async ({ page, overlay }) => {
    await overlay.run(
      { loginRedirect: "/workspace", bus: { showDepartedTrips: true } },
      async () => {
        await signInPrivateDebugUser(page, "/workspace");

        await page.goto("/catalog/bus");
        await waitForUiSettled(page);
        const routeControls = page.getByRole("button", {
          name: /^(调整路线|Change route)$/,
        });
        const dialog = page.getByRole("dialog", {
          name: /^(调整路线|Change route)$/,
        });
        await routeControls.click();
        const departed = dialog.getByRole("switch");
        await expect(departed).toBeChecked();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await page.context().clearCookies();
        await refreshIdentityOnSameRoute(page);
        await waitForUiSettled(page);
        await routeControls.click();
        await expect(departed).not.toBeChecked();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
      },
    );
  },
);
