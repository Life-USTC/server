import {
  type APIResponse,
  test as browserTest,
  expect,
  type Page,
} from "@playwright/test";
import { unflatten } from "devalue";
import { restReadScope } from "@/lib/oauth/scope-registry";
import { DEV_SEED } from "../../utils/dev-seed";
import { expectNavigationCount } from "../../utils/navigation-count";
import { authorizeDeviceBearer } from "../../utils/oauth-device-bearer";
import { observeAction } from "../../utils/observed-action";
import { gotoAndWaitForReady, waitForUiSettled } from "../../utils/page-ready";
import { type Shell, test } from "./shell-projection-fixture";

async function expectAvatarViewer(page: Page, name: string) {
  const avatar = page.locator("#app-user-menu").getByRole("button");
  await expect(avatar).toHaveCount(1);
  await expect(avatar).toBeVisible();
  await expect(avatar).toHaveAttribute("title", name);
}

function expectPrivate(response: APIResponse) {
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(response.headers()["cloudflare-cdn-cache-control"]).toBe("no-store");
  expect(response.headers().vary?.split(/,\s*/)).toContain("Cookie");
}

test("rendering-and-cache.cacheable-public-pages-14", {
  tag: "@Site/Web",
}, async ({ shell, page }) => {
  await shell.run(
    { incomplete: true, sessions: [{ user: 0 }, { user: 2 }, { user: 3 }] },
    async ({ users, flow, sessionCookie, incomplete }) => {
      const request = page.request;
      const contexts = [];
      for (const user of [users[0], ...incomplete]) {
        const context = await flow.newContext();
        contexts.push(context);
        await context.addCookies([await sessionCookie(user.id)]);
      }
      for (const locale of ["zh-cn", "en-us"]) {
        const headers = { "Accept-Language": locale };
        const anonymous = await request.get("/", { headers, maxRedirects: 0 });
        expect(anonymous.status()).toBe(200);
        expect(anonymous.headers()["content-type"]).toContain("text/html");
        for (const [index, context] of contexts.entries()) {
          const response = await context.request.get("/", {
            headers,
            maxRedirects: 0,
          });
          expect(response.status()).toBe(index === 0 ? 200 : 303);
          expect(response.headers().location).toBe(
            index === 0 ? undefined : "/account/welcome?callbackUrl=%2F",
          );
          expect(response.headers()["cache-control"]).toBe("private, no-store");
          expect(response.headers()["cloudflare-cdn-cache-control"]).toBe(
            "no-store",
          );
          const dataRedirect = await context.request.get("/__data.json", {
            headers,
            maxRedirects: 0,
          });
          expect(dataRedirect.status()).toBe(200);
          const envelope = await dataRedirect.json();
          if (index === 0) {
            expect(envelope.type).toBe("data");
            expect(JSON.stringify(envelope)).not.toContain(users[0].id);
          } else {
            expect(envelope).toEqual({
              type: "redirect",
              status: 303,
              location: "/account/welcome?callbackUrl=%2F",
            });
          }
          expect(dataRedirect.headers()["cache-control"]).toBe(
            "private, no-store",
          );
          expect(dataRedirect.headers()["cloudflare-cdn-cache-control"]).toBe(
            "no-store",
          );
          const page = await context.newPage();
          await gotoAndWaitForReady(page, "/");
          await expect(page).toHaveURL(
            index === 0 ? /\/$/ : /\/account\/welcome\?callbackUrl=%2F$/,
          );
          await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
          await flow.closePage(page);
        }
        const finalAnonymous = await request.get("/", {
          headers,
          maxRedirects: 0,
        });
        expect(finalAnonymous.status()).toBe(200);
        const html = await finalAnonymous.text();
        for (const user of [...users, ...incomplete]) {
          expect(html).not.toContain(user.id);
          expect(html).not.toContain(user.email);
        }
      }
    },
  );
});

test("rendering-and-cache.personal-overlays-4", { tag: "@Site/Web" }, async ({
  shell,
  page,
}) => {
  await shell.run(
    { device: true, sessions: [{ user: 0 }, { user: 1 }] },
    async ({ users, flow, origin, sessionCookie, client, profileRead }) => {
      const request = page.request;
      if (!client) throw new Error("Shell device client is required");
      const anonymous = await request.get("/_internal/shell-bootstrap");
      expect(anonymous.status()).toBe(200);
      expectPrivate(anonymous);
      expect(await anonymous.json()).toEqual({
        viewer: null,
        navigation: null,
      });
      const anonymousHome = await request.get("/_internal/home/viewer");
      expect(anonymousHome.status()).toBe(200);
      expectPrivate(anonymousHome);
      expect(await anonymousHome.json()).toEqual({ signedIn: false });
      for (const [index, user] of users.entries()) {
        const context = await flow.newContext();
        try {
          await context.addCookies([
            await sessionCookie(user.id),
            { name: "NEXT_LOCALE", value: "zh-cn", url: origin },
          ]);
          const response = await context.request.get(
            "/_internal/shell-bootstrap",
          );
          expect(response.status()).toBe(200);
          expectPrivate(response);
          const payload = await response.json();
          expect(payload.viewer).toEqual({
            id: user.id,
            name: user.name,
            username: user.username,
            image: null,
            isAdmin: false,
          });
          expect(payload.navigation).toMatchObject({
            userId: user.id,
            pendingTodosCount: index === 0 ? 2 : 0,
            subscribedSectionCount: index === 0 ? 1 : 0,
          });
          expect(Object.keys(payload.navigation).sort()).toEqual([
            "calendarItemsCount",
            "examsCount",
            "pendingHomeworksCount",
            "pendingTodosCount",
            "subscribedSectionCount",
            "unreadActivityNotificationsCount",
            "userId",
          ]);
          const home = await context.request.get(
            "/_internal/home/viewer?snapshotAt=2026-10-23T09%3A00%3A00%2B08%3A00",
          );
          expect(home.status()).toBe(200);
          expectPrivate(home);
          const homePayload = await home.json();
          expect(homePayload).toMatchObject({
            signedIn: true,
            navStats: { user: { id: user.id } },
            calendarSubscriptionUrl: null,
          });
          expect(homePayload.copy).toBeUndefined();
          expect(JSON.stringify(homePayload)).not.toContain(
            users[1 - index].id,
          );
          expect(JSON.stringify(homePayload).includes("Shell task")).toBe(
            index === 0,
          );
          const page = await context.newPage();
          for (const path of [
            "/catalog/courses",
            "/account/settings/preferences",
          ]) {
            const hydrated = await observeAction(
              () =>
                page.waitForResponse(
                  (response) =>
                    new URL(response.url()).pathname ===
                    "/_internal/shell-bootstrap",
                ),
              () => gotoAndWaitForReady(page, path),
            );
            expect(hydrated.request().resourceType()).toBe("fetch");
            expect(hydrated.headers()["cache-control"]).toBe(
              "private, no-store",
            );
            expect(await hydrated.json()).toEqual(payload);
            await expectAvatarViewer(page, user.name);
          }
          expect(JSON.stringify(payload)).not.toContain(user.email);
          expect(JSON.stringify(payload)).not.toContain(users[1 - index].id);
          const token = await authorizeDeviceBearer(
            context.request,
            origin,
            client.clientId,
            restReadScope("account.profile"),
          );
          const authorization = `Bearer ${token}`;
          await profileRead(user.id, async () => {
            const profile = await request.get("/api/account/profile", {
              headers: { authorization },
            });
            expect(profile.status()).toBe(200);
            expect(await profile.json()).toMatchObject({ id: user.id });
          });
          for (const transport of [request, context.request]) {
            const homeDenied = await transport.get("/_internal/home/viewer", {
              headers: { authorization },
            });
            expect(homeDenied.status()).toBe(401);
            expectPrivate(homeDenied);
            expect(await homeDenied.json()).toEqual({
              error: "Session authentication required",
            });

            const denied = await transport.get("/_internal/shell-bootstrap", {
              headers: { authorization },
            });
            expect(denied.status()).toBe(401);
            expectPrivate(denied);
            expect(await denied.json()).toEqual({
              error: "Session authentication required",
            });
          }
        } finally {
          await flow.closeContext(context);
        }
      }
    },
  );
});

test("rendering-and-cache.personal-overlays-5", { tag: "@Site/Web" }, async ({
  shell,
}) => {
  await shell.run(
    { existingFeedTokens: true, sessions: [{ user: 0 }, { user: 1 }] },
    async ({ users, flow, origin, sessionCookie }) => {
      for (const user of users) {
        const cookie = await sessionCookie(user.id);
        for (const javaScriptEnabled of [false, true]) {
          const context = await flow.newContext({
            javaScriptEnabled,
            viewport: { width: 1280, height: 900 },
          });
          try {
            await context.addCookies([
              cookie,
              { name: "NEXT_LOCALE", value: "en-us", url: origin },
            ]);
            const page = await context.newPage();
            const bootstrapRequests: string[] = [];
            page.on("request", (request) => {
              if (
                new URL(request.url()).pathname === "/_internal/shell-bootstrap"
              )
                bootstrapRequests.push(request.url());
            });
            const response = javaScriptEnabled
              ? await gotoAndWaitForReady(page, "/workspace/todos")
              : await page.goto("/workspace/todos");
            if (response) expect(response.status()).toBe(200);
            await expectAvatarViewer(page, user.name);
            const projection = await context.request.get(
              "/_internal/shell-bootstrap",
            );
            expect(projection.status()).toBe(200);
            const payload = await projection.json();
            expect(payload.viewer.id).toBe(user.id);
            const navigation = page.locator(
              '[data-shell-navigation="desktop"]',
            );
            for (const [path, field, unit] of [
              ["homeworks", "pendingHomeworksCount", "pending"],
              ["todos", "pendingTodosCount", "pending"],
              ["exams", "examsCount", "exams"],
              ["subscriptions", "subscribedSectionCount", "subscribed"],
            ] as const) {
              await expectNavigationCount(
                navigation,
                `/workspace/${path}`,
                payload.navigation[field],
                unit,
              );
            }
            expect(bootstrapRequests).toEqual([]);
            const calendarResponse = javaScriptEnabled
              ? await gotoAndWaitForReady(page, "/workspace/calendar")
              : await page.goto("/workspace/calendar");
            if (calendarResponse) expect(calendarResponse.status()).toBe(200);
            await expectAvatarViewer(page, user.name);
            await expect(
              page.locator("nav[data-shell-navigation]").first(),
            ).toHaveAttribute("data-shell-navigation-view", "root");
            await expectNavigationCount(
              navigation,
              "/workspace/calendar",
              payload.navigation.calendarItemsCount,
              "items",
            );
            expect(bootstrapRequests).toEqual([]);
          } finally {
            await flow.closeContext(context);
          }
        }
      }
    },
  );
});

test("rendering-and-cache.personal-overlays-7", { tag: "@Site/Web" }, async ({
  shell,
  page,
  context,
}) => {
  await shell.run(
    { sessions: [{ user: 0, deleted: true }, { user: 1 }, { user: 0 }] },
    async ({ users, origin, sessionCookie }) => {
      await context.addCookies([
        await sessionCookie(users[0].id),
        { name: "NEXT_LOCALE", value: "en-us", url: origin },
      ]);
      await gotoAndWaitForReady(page, "/workspace/todos");
      await expectAvatarViewer(page, users[0].name);
      const localStorageBefore = await page.evaluate(() =>
        JSON.stringify({ ...localStorage }),
      );
      expect(localStorageBefore).not.toContain(users[0].id);
      expect(localStorageBefore).not.toContain(users[0].name);
      await page.locator("#app-user-menu").getByRole("button").click();
      await page
        .getByRole("menuitem", { name: "Sign Out", exact: true })
        .click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator("#app-user-menu")).toHaveCount(0);
      const anonymous = await page.request.get("/_internal/shell-bootstrap");
      expect(await anonymous.json()).toEqual({
        viewer: null,
        navigation: null,
      });

      await context.addCookies([await sessionCookie(users[1].id)]);
      await gotoAndWaitForReady(page, "/catalog/courses");
      await expectAvatarViewer(page, users[1].name);
      await expect(
        page.locator("#app-user-menu").getByRole("button"),
      ).not.toHaveAttribute("title", users[0].name);
      const second = await page.request.get("/_internal/shell-bootstrap");
      expectPrivate(second);
      const secondPayload = await second.json();
      expect(secondPayload.navigation).toMatchObject({
        userId: users[1].id,
        pendingTodosCount: 0,
        subscribedSectionCount: 0,
      });
      expect(JSON.stringify(secondPayload)).not.toContain(users[0].id);
      await gotoAndWaitForReady(page, "/workspace/todos");
      await expect(page.locator("#main-content")).not.toContainText(
        "Shell task",
      );

      // A fresh authenticated navigation must also replace a previous signed-in projection.
      await context.addCookies([await sessionCookie(users[0].id)]);
      await page.reload();
      await expectAvatarViewer(page, users[0].name);
      await expect(
        page.locator("#app-user-menu").getByRole("button"),
      ).not.toHaveAttribute("title", users[1].name);
      const first = await page.request.get("/_internal/shell-bootstrap");
      const firstPayload = await first.json();
      expect(firstPayload.navigation).toMatchObject({
        userId: users[0].id,
        pendingTodosCount: 2,
        subscribedSectionCount: 1,
      });
      expect(JSON.stringify(firstPayload)).not.toContain(users[1].id);
      const localStorageAfter = await page.evaluate(() =>
        JSON.stringify({ ...localStorage }),
      );
      for (const user of users) {
        expect(localStorageAfter).not.toContain(user.id);
        expect(localStorageAfter).not.toContain(user.name);
        expect(localStorageAfter).not.toContain(user.email);
      }
    },
  );
});

test("rendering-and-cache.web-rendering-and-cache-1", {
  tag: "@Site/Web",
}, async ({ shell }) => {
  await shell.run(
    {
      sessions: [
        { user: 0 },
        { user: 1, renewed: false },
        { user: 0 },
        { user: 1, renewed: false },
      ],
    },
    async ({ users, flow, origin, sessionCookie, teacher }) => {
      for (const locale of ["zh-cn", "en-us"]) {
        const anonymous = await flow.newContext();
        const signed = await flow.newContext();
        const otherSigned = await flow.newContext();
        try {
          await anonymous.addCookies([
            { name: "NEXT_LOCALE", value: locale, url: origin },
          ]);
          await signed.addCookies([
            { name: "NEXT_LOCALE", value: locale, url: origin },
            await sessionCookie(users[0].id),
          ]);
          await otherSigned.addCookies([
            { name: "NEXT_LOCALE", value: locale, url: origin },
            await sessionCookie(users[1].id),
          ]);
          for (const path of [
            "/catalog/courses",
            `/catalog/courses/${DEV_SEED.course.jwId}`,
            "/catalog/sections",
            `/catalog/sections/${DEV_SEED.section.jwId}`,
            "/catalog/teachers",
            `/catalog/teachers/${teacher.id}`,
          ]) {
            for (const transport of [
              signed.request,
              anonymous.request,
              otherSigned.request,
            ]) {
              const document = await transport.get(path, {
                headers: { accept: "text/html" },
              });
              expect(document.status(), path).toBe(200);
              const html = await document.text();
              for (const user of users) {
                expect(html, path).not.toContain(user.id);
                expect(html, path).not.toContain(user.name);
                expect(html, path).not.toContain(user.email);
              }
              const dataResponse = await transport.get(`${path}/__data.json`);
              expect(dataResponse.status(), path).toBe(200);
              const body = await dataResponse.json();
              expect(body.type, path).toBe("data");
              const data = Object.assign(
                {},
                ...body.nodes
                  .filter((node: { type: string }) => node?.type === "data")
                  .map((node: { data: unknown[] }) => unflatten(node.data)),
              );
              expect(data.user, path).toBeNull();
              expect(data.resolveViewerOnClient, path).toBe(true);
              expect(data.navStats, path).toBeUndefined();
              if (data.descriptionData)
                expect(data.descriptionData.viewer).toMatchObject({
                  userId: null,
                  isAuthenticated: false,
                });
              if (data.viewer)
                expect(data.viewer).toMatchObject({
                  signedIn: false,
                  isSubscribed: false,
                });
              if (data.homeworkData)
                expect(data.homeworkData.viewer).toMatchObject({
                  userId: null,
                  isAuthenticated: false,
                });
              const serialized = JSON.stringify(data);
              for (const user of users) {
                expect(serialized, path).not.toContain(user.id);
                expect(serialized, path).not.toContain(user.name);
                expect(serialized, path).not.toContain(user.email);
              }
            }
          }
          const page = await signed.newPage();
          await gotoAndWaitForReady(page, "/workspace/todos");
          await expectAvatarViewer(page, users[0].name);
          await expect(page.getByTestId("workspace-sidebar-back")).toHaveCount(
            0,
          );
          await expect(
            page.locator("nav[data-shell-navigation]"),
          ).toHaveAttribute("data-shell-navigation-view", "root");
          await page
            .locator("nav[data-shell-navigation]")
            .locator('[data-slot="sidebar-content"] a[href="/campus"]')
            .click();
          await expect(page).toHaveURL(/\/campus$/);
          await expect(
            page.locator("nav[data-shell-navigation]").first(),
          ).toHaveAttribute("data-shell-navigation-view", "root");
          const catalogData = await observeAction(
            () =>
              page.waitForResponse(
                (response) =>
                  new URL(response.url()).pathname ===
                  "/catalog/courses/__data.json",
              ),
            () =>
              page
                .locator(
                  '[data-shell-navigation="desktop"] a[href="/catalog/courses"]',
                )
                .click(),
          );
          expect(catalogData.status()).toBe(200);
          await expect(page).toHaveURL(/\/catalog\/courses$/);
          await expectAvatarViewer(page, users[0].name);
          await page
            .locator(
              `#main-content a[href="/catalog/courses/${DEV_SEED.course.jwId}"]:visible`,
            )
            .first()
            .click();
          await expect(page).toHaveURL(
            new RegExp(`/catalog/courses/${DEV_SEED.course.jwId}$`),
          );
          await expectAvatarViewer(page, users[0].name);
        } finally {
          await flow.closeContext(anonymous);
          await flow.closeContext(signed);
          await flow.closeContext(otherSigned);
        }
      }
    },
  );
});

function normalizePublicHtml(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  for (const element of document.querySelectorAll("[nonce]"))
    element.removeAttribute("nonce");
  const generatedIds = new Map<string, string>();
  for (const element of document.querySelectorAll(
    "[data-scroll-area-viewport] > [data-scroll-area-content][id]",
  )) {
    if (!/^bits-\d+$/.test(element.id)) continue;
    if (generatedIds.has(element.id))
      throw new Error("Duplicate generated accessibility ID");
    generatedIds.set(
      element.id,
      `generated-scroll-content-${generatedIds.size}`,
    );
  }
  const references = [
    "for",
    "form",
    "list",
    "headers",
    "aria-activedescendant",
    "aria-labelledby",
    "aria-describedby",
    "aria-controls",
    "aria-owns",
    "aria-details",
    "aria-errormessage",
    "aria-flowto",
  ];
  for (const element of document.querySelectorAll("*")) {
    const normalizedId = generatedIds.get(element.id);
    if (normalizedId) element.id = normalizedId;
    for (const attribute of references) {
      const value = element.getAttribute(attribute);
      if (value === null) continue;
      element.setAttribute(
        attribute,
        value.replace(/\S+/g, (id) => generatedIds.get(id) ?? id),
      );
    }
    for (const attribute of ["href", "xlink:href"]) {
      const value = element.getAttribute(attribute);
      if (!value?.startsWith("#")) continue;
      const id = generatedIds.get(value.slice(1));
      if (id) element.setAttribute(attribute, `#${id}`);
    }
  }
  return document.documentElement.outerHTML;
}

// Check that the observation adapter cannot hide changed public content or broken references.
browserTest(
  "public HTML normalization preserves text and accessibility relationships",
  { tag: "@Site/Web" },
  async ({ page }) => {
    const markup = (id: string, reference = id, text = "Public content") =>
      `<div data-scroll-area-viewport><div data-scroll-area-content id="${id}">${text}</div></div><button aria-controls="${reference}" aria-label="Open content">Open</button><a href="#${reference}">Jump</a>`;
    const original = await page.evaluate(normalizePublicHtml, markup("bits-1"));
    expect(await page.evaluate(normalizePublicHtml, markup("bits-42"))).toBe(
      original,
    );
    expect(
      await page.evaluate(normalizePublicHtml, markup("bits-42", "bits-99")),
    ).not.toBe(original);
    expect(
      await page.evaluate(
        normalizePublicHtml,
        markup("bits-42", "bits-42", "Different private content"),
      ),
    ).not.toBe(original);
  },
);

test("rendering-and-cache.web-rendering-and-cache-2", {
  tag: "@Site/Web",
}, async ({ shell, page }) => {
  await shell.run(
    { sessions: [{ user: 0 }, { user: 1 }, { user: 0 }, { user: 1 }] },
    async ({ users, flow, origin, sessionCookie, teacher, organizer }) => {
      const paths = [
        "/catalog/courses",
        `/catalog/courses?search=${encodeURIComponent(DEV_SEED.course.code)}`,
        `/catalog/courses/${DEV_SEED.course.jwId}`,
        "/catalog/sections",
        `/catalog/sections/${DEV_SEED.section.jwId}`,
        "/catalog/teachers",
        `/catalog/teachers/${teacher.id}`,
        "/catalog/links",
        "/catalog/young-events",
        `/catalog/young-events/${DEV_SEED.youngEvent.youngId}`,
        "/catalog/young-events/calendar",
        "/catalog/young-events/organizers",
        `/catalog/young-events/organizers/${organizer.id}`,
      ];
      async function publicHtml(response: APIResponse) {
        expect(response.status(), response.url()).toBe(200);
        // The edge caches anonymous HTML internally, then marks its fresh-nonce browser response private.
        expect(response.headers()["cache-control"], response.url()).toBe(
          "private, no-store",
        );
        const body = await response.text();
        const requestId = response.headers()["x-request-id"];
        for (const user of users) {
          expect(body, response.url()).not.toContain(user.id);
          expect(body, response.url()).not.toContain(user.name);
          expect(body, response.url()).not.toContain(user.email);
        }
        return page.evaluate(
          normalizePublicHtml,
          requestId ? body.replaceAll(requestId, "REQUEST_ID") : body,
        );
      }
      for (const locale of ["zh-cn", "en-us"]) {
        const anonymous = await flow.newContext();
        const signedContexts = await Promise.all(
          users.map(() => flow.newContext()),
        );
        try {
          const localeCookie = {
            name: "NEXT_LOCALE",
            value: locale,
            url: origin,
          };
          await anonymous.addCookies([localeCookie]);
          for (const [index, signed] of signedContexts.entries())
            await signed.addCookies([
              localeCookie,
              await sessionCookie(users[index].id),
            ]);
          for (const path of paths) {
            const expected = await publicHtml(
              await anonymous.request.get(path, {
                headers: { accept: "text/html" },
              }),
            );
            for (const signed of signedContexts) {
              const actual = await publicHtml(
                await signed.request.get(path, {
                  headers: { accept: "text/html" },
                }),
              );
              expect(actual, `${locale}:${path}`).toBe(expected);
            }
          }
          for (const [index, signed] of signedContexts.entries()) {
            const privateProjection = await signed.request.get(
              "/_internal/shell-bootstrap",
            );
            expectPrivate(privateProjection);
            expect((await privateProjection.json()).viewer.id).toBe(
              users[index].id,
            );
          }
        } finally {
          await flow.closeContext(anonymous);
          await Promise.all(
            signedContexts.map((context) => flow.closeContext(context)),
          );
        }
      }
    },
  );
});

function observeShellIdentities(page: Page) {
  const identities: string[] = [];
  const identityPaths = new Set([
    "/_internal/shell-bootstrap",
    "/api/account/profile",
    "/api/auth/get-session",
  ]);
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (identityPaths.has(path)) identities.push(path);
  });
  return identities;
}

const shellViewerPages: {
  name: string;
  bus?: boolean;
  page: (fixture: Shell) => { path: string; projection: string };
}[] = [
  {
    name: "course",
    page: () => ({
      path: `/catalog/courses/${DEV_SEED.course.jwId}`,
      projection: "/api/community/descriptions",
    }),
  },
  {
    name: "teacher",
    page: ({ teacher }) => ({
      path: `/catalog/teachers/${teacher.id}`,
      projection: "/api/community/descriptions",
    }),
  },
  {
    name: "section",
    page: () => ({
      path: `/catalog/sections/${DEV_SEED.section.jwId}`,
      projection: `/_internal/catalog/sections/${DEV_SEED.section.jwId}/viewer`,
    }),
  },
  {
    name: "links",
    page: () => ({
      path: "/catalog/links",
      projection: "/_internal/catalog/links/viewer",
    }),
  },
  {
    name: "bus",
    bus: true,
    page: () => ({
      path: "/catalog/bus",
      projection: "/api/workspace/bus-preferences",
    }),
  },
  {
    name: "young event",
    page: ({ event }) => ({
      path: `/catalog/young-events/${event.youngId}`,
      projection: `/api/workspace/young-event-subscriptions/${event.youngId}`,
    }),
  },
  {
    name: "young organizer",
    page: ({ organizer }) => ({
      path: `/catalog/young-events/organizers/${organizer.id}`,
      projection: `/api/workspace/young-organizer-subscriptions/${organizer.id}`,
    }),
  },
  {
    name: "young calendar",
    page: () => ({
      path: "/catalog/young-events/calendar?view=day&date=2035-09-10",
      projection: "/api/workspace/calendar/events",
    }),
  },
];

for (const scenario of shellViewerPages) {
  test(`user.shell-viewer: ${scenario.name} public projection`, {
    tag: "@Site/Web",
  }, async ({ shell, page, context }) => {
    await shell.run(
      { bus: scenario.bus, sessions: [{ user: 0 }] },
      async (fixture) => {
        const { users, sessionCookie } = fixture;
        await context.addCookies([await sessionCookie(users[0].id)]);
        const identities = observeShellIdentities(page);
        const item = scenario.page(fixture);
        const [personal, shell] = await observeAction(
          () =>
            Promise.all([
              page.waitForResponse(
                (response) =>
                  new URL(response.url()).pathname === item.projection &&
                  response.request().method() === "GET",
              ),
              page.waitForResponse(
                (response) =>
                  new URL(response.url()).pathname ===
                  "/_internal/shell-bootstrap",
              ),
            ]),
          () => gotoAndWaitForReady(page, item.path),
        );
        expect(personal.status(), item.path).toBe(200);
        expect((await shell.json()).viewer.id, item.path).toBe(users[0].id);
        await expectAvatarViewer(page, users[0].name ?? "");
        expect(identities, item.path).toEqual(["/_internal/shell-bootstrap"]);
      },
    );
  });
}

test("user.shell-viewer: retry failed identity without public page invalidation", {
  tag: "@Site/Web",
}, async ({ shell, page, context }) => {
  await shell.run(
    { sessions: [{ user: 0 }] },
    async ({ users, sessionCookie, flow }) => {
      await context.addCookies([await sessionCookie(users[0].id)]);
      const identities = observeShellIdentities(page);
      let failures = 2;
      await flow.route(page, "**/_internal/shell-bootstrap", async (route) => {
        if (failures-- > 0) await route.fulfill({ status: 503 });
        else await route.continue();
      });
      await page.goto("/catalog/links");
      const retry = page.locator("#main-content").getByRole("button", {
        name: /^(重试|Retry)$/i,
      });
      await expect(retry).toBeVisible();
      const publicRequests: string[] = [];
      page.on("request", (request) => {
        if (
          request.isNavigationRequest() ||
          request.url().includes("__data.json")
        )
          publicRequests.push(request.url());
      });
      await page.evaluate(() => {
        document.documentElement.dataset.shellRetryDocument = "retained";
      });
      const failed = await observeAction(
        () =>
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === "/_internal/shell-bootstrap",
          ),
        () => retry.click(),
      );
      expect(failed.status()).toBe(503);
      await expect(retry).toBeVisible();
      const personal = await observeAction(
        () =>
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname ===
              "/_internal/catalog/links/viewer",
          ),
        () => retry.click(),
      );
      expect(personal.status()).toBe(200);
      await expectAvatarViewer(page, users[0].name ?? "");
      await expect(retry).toHaveCount(0);
      expect(identities).toEqual(Array(3).fill("/_internal/shell-bootstrap"));
      expect(publicRequests).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.dataset.shellRetryDocument,
        ),
      ).toBe("retained");
    },
  );
});

test("user.shell-viewer: private navigation retains the viewer on the public section", {
  tag: "@Site/Web",
}, async ({ shell, page, context }) => {
  await shell.run(
    { feedToken: true, sessions: [{ user: 0 }] },
    async ({ users, sessionCookie }) => {
      await context.addCookies([await sessionCookie(users[0].id)]);
      const identities = observeShellIdentities(page);
      await gotoAndWaitForReady(page, "/workspace/calendar");
      await expectAvatarViewer(page, users[0].name ?? "");
      expect(identities).toEqual([]);
      await gotoAndWaitForReady(page, "/workspace/subscriptions");
      expect(identities).toEqual([]);
      const destination = `/catalog/sections/${DEV_SEED.section.jwId}`;
      // The real subscribed-section link retains the root-layout viewer.
      const projected = await observeAction(
        () =>
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname ===
              `/_internal/catalog/sections/${DEV_SEED.section.jwId}/viewer`,
          ),
        () =>
          page
            .getByRole("main")
            .locator(`a[href="${destination}"]:visible`)
            .first()
            .click(),
      );
      expect(projected.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${destination}$`));
      await expectAvatarViewer(page, users[0].name ?? "");
      expect(identities).toEqual([]);
    },
  );
});

test("user.shell-viewer: real sign-in initializes the public section projections", {
  tag: "@Site/Web",
}, async ({ shell, page, context }) => {
  await shell.run(
    { debug: true, sessions: [{ user: 0 }] },
    async ({ users, sessionCookie, debugUser }) => {
      const identities = observeShellIdentities(page);
      const destination = `/catalog/sections/${DEV_SEED.section.jwId}`;
      // Prime a different authenticated viewer before the real sign-in changes users.
      await context.addCookies([await sessionCookie(users[0].id)]);
      const priorBootstrap = await observeAction(
        () =>
          page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === "/_internal/shell-bootstrap",
          ),
        () => gotoAndWaitForReady(page, destination),
      );
      expect((await priorBootstrap.json()).viewer.id).toBe(users[0].id);
      await expectAvatarViewer(page, users[0].name ?? "");
      expect(identities).toEqual(["/_internal/shell-bootstrap"]);
      // Signing in directly to a public detail retains the focused root layout.
      // The completed login must initialize its private shell projection.
      await context.clearCookies();
      await gotoAndWaitForReady(
        page,
        `/account/sign-in?callbackUrl=${encodeURIComponent(destination)}`,
      );
      identities.length = 0;
      const viewerPath = `/_internal/catalog/sections/${DEV_SEED.section.jwId}/viewer`;
      if (!debugUser) throw new Error("Missing debug user fixture");
      const [signedInBootstrap, signedInViewer] = await observeAction(
        () =>
          Promise.all(
            ["/_internal/shell-bootstrap", viewerPath].map(async (path) => {
              const request = await page.waitForEvent("requestfinished", {
                predicate: (request) =>
                  request.method() === "GET" &&
                  new URL(request.url()).pathname === path,
              });
              const response = await request.response();
              if (!response)
                throw new Error("Finished request has no response");
              expect(response.status()).toBe(200);
              return response.json();
            }),
          ),
        () =>
          page
            .getByRole("button", {
              name: /Debug User \(Dev\)|调试用户（开发）/i,
            })
            .click(),
      );
      expect(signedInBootstrap.viewer).toMatchObject({
        id: debugUser.id,
        name: DEV_SEED.debugName,
      });
      expect(signedInViewer.homeworkData.viewer.userId).toBe(debugUser.id);
      await expect(page).toHaveURL(new RegExp(`${destination}$`));
      await expectAvatarViewer(page, DEV_SEED.debugName);
      expect(identities).toEqual(["/_internal/shell-bootstrap"]);
      await waitForUiSettled(page);
    },
  );
});

test("overview.public-html-viewer-independent", { tag: "@Site/Web" }, async ({
  shell,
  page,
}) => {
  await shell.run(
    { sessions: [{ user: 0 }, { user: 1 }] },
    async ({ users, flow, sessionCookie }) => {
      const request = page.request;
      for (const user of users) {
        const context = await flow.newContext({
          javaScriptEnabled: false,
        });
        try {
          await context.addCookies([await sessionCookie(user.id)]);
          const response = await context.request.get("/", { maxRedirects: 0 });
          expect(response.status()).toBe(200);
          expect(response.headers().location).toBeUndefined();
          const html = await response.text();
          for (const owner of users) {
            expect(html).not.toContain(owner.id);
            expect(html).not.toContain(owner.name);
            expect(html).not.toContain(owner.email);
          }
          expect(html).not.toContain("Shell task");
        } finally {
          await flow.closeContext(context);
        }
        for (const locale of ["zh-cn", "en-us"]) {
          const response = await request.get("/", {
            headers: { "Accept-Language": locale },
          });
          expect(response.status()).toBe(200);
          const html = await response.text();
          for (const owner of users) {
            expect(html).not.toContain(owner.id);
            expect(html).not.toContain(owner.email);
            expect(html).not.toContain(owner.name);
          }
          expect(html).not.toContain("Shell task");
          const dataResponse = await request.get("/__data.json", {
            headers: { "Accept-Language": locale },
          });
          expect(dataResponse.status()).toBe(200);
          const envelope = await dataResponse.json();
          const projection = Object.assign(
            {},
            ...envelope.nodes
              .filter((node: { type: string } | null) => node?.type === "data")
              .map((node: { data: unknown[] }) => unflatten(node.data)),
          );
          expect(projection.user).toBeNull();
          expect(projection.navStats).toBeUndefined();
          for (const owner of users)
            expect(JSON.stringify(projection)).not.toContain(owner.id);
          expect(JSON.stringify(projection)).not.toContain("Shell task");
        }
      }
    },
  );
});

const roomTest = test.extend({
  workerOutboundJson: {
    url: "https://static.life-ustc.tiankaima.dev/room_maps.json",
    json: {
      rooms: [
        {
          code: "3A204",
          building: "Shell projection fixture",
          floor: "2",
          imagePath: "imgs/rooms/3A204.png",
          sourceImagePath: "imgs/rooms/fixture-floor.png",
        },
      ],
    },
  },
});

roomTest(
  "public navigation data keeps the root projection independent of session changes",
  {
    tag: "@Site/Web",
  },
  async ({ shell, page: _page }) => {
    await shell.run(
      { sessions: [{ user: 0 }, { user: 1 }] },
      async ({ users, flow, sessionCookie, origin }) => {
        const context = await flow.newContext();
        const anonymous = await flow.newContext();
        const signedIn = await context.newPage();
        await context.addCookies([await sessionCookie(users[0].id)]);
        await gotoAndWaitForReady(signedIn, "/news");
        await expectAvatarViewer(signedIn, users[0].name ?? "");
        const paths = [
          "/news",
          "/search",
          "/catalog/rooms",
          `/community/users/${users[0].username}`,
        ];
        for (const locale of ["zh-cn", "en-us"]) {
          await context.addCookies([
            { name: "NEXT_LOCALE", value: locale, url: origin },
          ]);
          await anonymous.addCookies([
            { name: "NEXT_LOCALE", value: locale, url: origin },
          ]);
          for (const path of paths) {
            const response = await context.request.get(`${path}/__data.json`);
            expect(response.status(), path).toBe(200);
            expect(response.headers()["x-life-public-navigation"], path).toBe(
              "1",
            );
            expect(response.headers()["cache-control"], path).toBe(
              "private, no-store",
            );
            const envelope = await response.json();
            const anonymousResponse = await anonymous.request.get(
              `${path}/__data.json`,
            );
            expect(anonymousResponse.status(), path).toBe(200);
            // Compare every root and leaf node: a public profile may legitimately
            // name its subject, but signing in must never add viewer-only fields.
            expect(envelope, `${locale}:${path}`).toEqual(
              await anonymousResponse.json(),
            );
            if (path === "/catalog/rooms") {
              const projection = Object.assign(
                {},
                ...envelope.nodes
                  .filter(
                    (node: { type: string } | null) => node?.type === "data",
                  )
                  .map((node: { data: unknown[] }) => unflatten(node.data)),
              );
              expect(projection.buildings, locale).toEqual([
                {
                  building: "Shell projection fixture",
                  campus: null,
                  floors: [{ floor: "2", codes: ["3A204"] }],
                  roomCount: 1,
                },
              ]);
            }
            const root = unflatten(envelope.nodes[0].data);
            expect(root, path).toMatchObject({
              user: null,
              resolveViewerOnClient: true,
              locale,
            });
          }
        }
        let networkRequests = 0;
        signedIn.on("request", (request) => {
          if (new URL(request.url()).searchParams.has("session-change"))
            networkRequests++;
        });
        const dataPath =
          "/news/__data.json?x-sveltekit-invalidated=10&session-change=1";
        const first = await signedIn.evaluate(
          async (path) => (await fetch(new URL(path, location.origin))).json(),
          dataPath,
        );
        await context.clearCookies();
        await context.addCookies([
          await sessionCookie(users[1].id),
          { name: "NEXT_LOCALE", value: "en-us", url: origin },
        ]);
        const second = await signedIn.evaluate(
          async (path) => (await fetch(new URL(path, location.origin))).json(),
          dataPath,
        );
        expect(networkRequests).toBe(1);
        expect(unflatten(first.nodes[0].data)).toMatchObject({
          user: null,
          resolveViewerOnClient: true,
        });
        expect(second).toEqual(first);
        const bootstrap = await context.request.get(
          "/_internal/shell-bootstrap",
        );
        expect((await bootstrap.json()).viewer.id).toBe(users[1].id);
        const workspace = await context.request.get(
          "/workspace/todos/__data.json",
        );
        expect(workspace.headers()["x-life-public-navigation"]).toBeUndefined();
        expect(unflatten((await workspace.json()).nodes[0].data)).toMatchObject(
          {
            user: { id: users[1].id },
          },
        );
      },
    );
  },
);
