import { expect, type Page } from "@playwright/test";
import { arrangeBusTimetable } from "../../../shared/bus-timetable";
import { createCatalogContractFixture } from "../../../shared/catalog-contract-fixture";
import { DEV_SEED_ANCHOR } from "../../utils/dev-seed";
import { waitForUiSettled } from "../../utils/page-ready";
import { test } from "../../utils/personal-preferences-fixture";
import { arrangeWeatherCache } from "../../utils/weather-cache-fixture";

const selectors = {
  canonical: 'link[rel="canonical"]',
  description: 'meta[name="description"]',
  ogTitle: 'meta[property="og:title"]',
  ogDescription: 'meta[property="og:description"]',
  ogType: 'meta[property="og:type"]',
  ogUrl: 'meta[property="og:url"]',
  ogSiteName: 'meta[property="og:site_name"]',
  ogLocale: 'meta[property="og:locale"]',
  ogLocaleAlternate: 'meta[property="og:locale:alternate"]',
  ogImage: 'meta[property="og:image"]',
  ogImageType: 'meta[property="og:image:type"]',
  ogImageWidth: 'meta[property="og:image:width"]',
  ogImageHeight: 'meta[property="og:image:height"]',
  ogImageAlt: 'meta[property="og:image:alt"]',
  twitterCard: 'meta[name="twitter:card"]',
  twitterTitle: 'meta[name="twitter:title"]',
  twitterDescription: 'meta[name="twitter:description"]',
  twitterImage: 'meta[name="twitter:image"]',
  twitterImageAlt: 'meta[name="twitter:image:alt"]',
};
async function metadata(page: Page, html: string | null) {
  return page.evaluate(
    ({ html, selectors }) => {
      const doc =
        html === null
          ? document
          : new DOMParser().parseFromString(html, "text/html");
      return {
        lang: doc.documentElement.lang,
        values: Object.fromEntries(
          Object.entries(selectors).map(([key, selector]) => [
            key,
            Array.from(doc.head.querySelectorAll(selector)).map(
              (node) =>
                node.getAttribute("content") ?? node.getAttribute("href") ?? "",
            ),
          ]),
        ),
      };
    },
    { html, selectors },
  );
}

for (const [path, domain, auth] of [
  ["/terms", "Site", "public"],
  ["/catalog/courses/[jwId]", "Course", "public"],
  ["/workspace/todos", "Todo", "user"],
  ["/account/settings/profile", "Account", "user"],
  ["/admin/users", "Admin", "admin"],
  ["/oauth/authorize", "OAuth", "user"],
]) {
  test(`ui.social-sharing-metadata-1: ${path} ${auth}`, {
    tag: `@${domain}/Web`,
  }, async ({ page, preferenceFlow, isolatedWorker }) => {
    await preferenceFlow.run(async () => {
      const db = isolatedWorker.database.owner;
      const origin = isolatedWorker.origin;
      if (path === "/oauth/authorize") {
        await preferenceFlow.prepare(() => arrangeBusTimetable(db));
      }
      await preferenceFlow.prepare(() => arrangeWeatherCache(origin));
      const browserErrors: string[] = [];
      page.on("pageerror", (error) => browserErrors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") browserErrors.push(message.text());
      });
      const marker = crypto.randomUUID();
      const secrets = [
        `private-title-${marker}`,
        `private-body-${marker}`,
        `feed-token-${marker}`,
        `client-secret-${marker}`,
        `authorization-code-${marker}`,
        `oauth-state-${marker}`,
      ];
      const user = await db.user.create({
        data: {
          name: `Private user ${marker}`,
          username: `meta${marker.slice(0, 8)}`,
          email: `metadata-${marker}@example.test`,
          emailVerified: true,
          isAdmin: auth === "admin",
          calendarFeedToken: secrets[2],
        },
      });
      await db.todo.create({
        data: {
          userId: user.id,
          title: secrets[0],
          content: secrets[1],
          dueAt: new Date(DEV_SEED_ANCHOR.recommendedAtTime),
        },
      });
      const client = await db.oAuthClient.create({
        data: {
          clientId: `metadata-${marker}`,
          clientSecret: secrets[3],
          userId: user.id,
          name: `Private client ${marker}`,
          redirectUris: [`${origin}/e2e/oauth/callback`],
          scopes: ["openid", "profile"],
        },
      });
      const pagePath = path.includes("[jwId]")
        ? path.replace(
            "[jwId]",
            String((await createCatalogContractFixture(db)).courses[0].jwId),
          )
        : path;
      const localizedDescriptions: string[] = [];
      for (const locale of ["zh-cn", "en-us"] as const) {
        await test.step(`${locale} ${pagePath}`, async () => {
          const privatePage = auth !== "public";
          await page.context().clearCookies();
          await page
            .context()
            .addCookies([
              { name: "NEXT_LOCALE", value: locale, url: origin },
              ...(privatePage
                ? [(await isolatedWorker.createSession(user.id)).cookie]
                : []),
            ]);
          const url = new URL(pagePath, origin);
          if (url.pathname.startsWith("/workspace/")) {
            url.searchParams.set(
              "snapshotAt",
              DEV_SEED_ANCHOR.recommendedAtTime,
            );
          }
          url.searchParams.set("code", secrets[4]);
          url.searchParams.set("state", secrets[5]);
          url.searchParams.set(
            "callbackUrl",
            `/workspace/todos?token=${secrets[2]}`,
          );
          if (pagePath === "/oauth/authorize") {
            url.searchParams.set("client_id", client.clientId);
            url.searchParams.set("scope", "openid profile");
            url.searchParams.set(
              "redirect_uri",
              `${origin}/e2e/oauth/callback`,
            );
          }
          const response = await page.goto(`${url.pathname}${url.search}`);
          if (!response)
            throw new Error(`No document response for ${pagePath}`);
          expect(response.status(), pagePath).toBe(200);
          expect(new URL(page.url()).pathname).toBe(
            new URL(pagePath, origin).pathname,
          );
          const raw = await metadata(page, await response.text());
          await waitForUiSettled(page);
          const hydrated = await metadata(page, null);
          expect(browserErrors, pagePath).toEqual([]);
          expect(hydrated).toEqual(raw);
          expect(raw.lang).toBe(locale);
          for (const [key, values] of Object.entries(raw.values)) {
            expect(values, `${pagePath}: ${key}`).toHaveLength(1);
            expect(values[0].trim(), `${pagePath}: ${key}`).not.toBe("");
          }
          const values = Object.fromEntries(
            Object.entries(raw.values).map(([key, value]) => [key, value[0]]),
          );
          expect(values.ogDescription).toBe(values.description);
          expect(values.twitterDescription).toBe(values.description);
          expect(values.twitterTitle).toBe(values.ogTitle);
          expect(values.twitterImage).toBe(values.ogImage);
          expect(values.twitterImageAlt).toBe(values.ogImageAlt);
          expect(values.ogLocale).toBe(locale === "zh-cn" ? "zh_CN" : "en_US");
          expect(values.ogLocaleAlternate).toBe(
            locale === "zh-cn" ? "en_US" : "zh_CN",
          );
          expect(values.canonical).toBe(
            `${new URL(origin).origin}${url.pathname}`,
          );
          expect(values.ogUrl).toBe(values.canonical);
          expect(values.ogType).toBe("website");
          expect(values.ogSiteName).toBe("Life@USTC");
          expect(values.twitterCard).toBe("summary_large_image");
          expect(values.ogImage).toBe(
            `${new URL(origin).origin}/open-graph.png`,
          );
          expect([
            values.ogImageWidth,
            values.ogImageHeight,
            values.ogImageType,
          ]).toEqual(["1200", "630", "image/png"]);
          const allValues = JSON.stringify(values);
          for (const secret of secrets) expect(allValues).not.toContain(secret);
          if (privatePage || pagePath.startsWith("/account/")) {
            expect(values.description).toBe(
              locale === "zh-cn"
                ? "中国科学技术大学课程与日程管理系统"
                : "USTC course and schedule management system",
            );
            for (const privateValue of [user.name, user.email, client.name])
              if (privateValue) expect(allValues).not.toContain(privateValue);
          }
          localizedDescriptions.push(values.description);
        });
      }
      expect(localizedDescriptions, pagePath).toHaveLength(2);
      expect(localizedDescriptions[0], pagePath).not.toBe(
        localizedDescriptions[1],
      );
    });
  });
}
