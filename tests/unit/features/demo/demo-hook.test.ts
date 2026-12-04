import type { Handle } from "@sveltejs/kit/hooks";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createDemoSession } from "@/features/demo/server/demo-session";
import { handle } from "@/hooks.server";
import {
  resolvePublicSsrMode,
  shouldRoutePublicSsrCache,
} from "@/lib/cloudflare/public-ssr-gateway";

const { session, persist } = vi.hoisted(() => ({
  session: vi.fn(),
  persist: vi.fn(),
}));
vi.mock("@/lib/auth/core", () => ({
  getSessionFromHeadersWithResponseHeaders: session,
}));
vi.mock("@/lib/db/feature-event-store", () => ({
  writeObservabilityBatch: persist,
}));
let token: string;
const publicReadingPaths = [
  "/community/users/sample-xia",
  "/community/users/demo-community-qiu",
  "/community/users/sample-xia/__data.json",
  "/api/community/users/sample-qiu",
  // Membership and 404 belong to the sealed profile reader, not this structural gate.
  "/community/users/ordinary-user",
  "/api/community/users/ordinary-user",
  "/terms",
  "/privacy/__data.json",
  "/guides/markdown-support",
  "/community/comments/guide",
  "/usage/mobile",
  "/usage/bot/__data.json",
  "/usage/cli",
  "/usage/mcp?client=other",
  "/api-docs",
  "/api/docs",
  "/api/docs/tag/catalog-section",
  "/api/docs/tag/catalog-section/__data.json",
  "/api/docs/tag/catalog-section/GET/api/catalog/sections",
  "/api/openapi",
];
beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/demo_hook_test");
  vi.stubEnv("DEMO_ENABLED", "1");
  vi.stubEnv("AUTH_SECRET", "unit-demo-hook-secret");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-24T01:00:00Z"));
  token = await createDemoSession();
});
afterEach(() => vi.useRealTimers());

async function request(
  path: string,
  method = "GET",
  headers: HeadersInit = {},
) {
  const url = new URL(path, "https://life.test");
  const locals = {} as App.Locals;
  const resolve = vi.fn<Parameters<Handle>[0]["resolve"]>(async () =>
    Response.json(
      { accepted: true },
      {
        headers: {
          "cache-control": "public, max-age=300",
          "x-life-public-navigation": "1",
        },
      },
    ),
  );
  const waitUntil = vi.fn();
  const serialize = vi.fn<
    Parameters<Handle>[0]["event"]["cookies"]["serialize"]
  >(() => "life-ustc.demo=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
  const response = await handle({
    event: {
      url,
      request: new Request(url, {
        method,
        headers: { cookie: `life-ustc.demo=${token}`, ...headers },
      }),
      params: {},
      route: { id: path },
      locals,
      cookies: { get: () => undefined, serialize },
      platform: { context: { waitUntil } },
    },
    resolve,
  } as unknown as Parameters<Handle>[0]);
  return { response, resolve, locals, waitUntil, serialize };
}

it.each([
  ...publicReadingPaths,
  "/",
  "/__data.json",
  "/search",
  "/search?q=algebra",
  "/search/__data.json?q=algebra",
  "/api/search?q=algebra&scope=workspace&locale=en-us",
  "/_internal/home/viewer",
  "/_internal/home/campus-now?section=bus",
  "/_internal/home/notices",
  "/_internal/home/activities",
  "/workspace/todos",
  "/workspace/todos/__data.json",
  "/api/workspace/todos",
  "/account/settings/profile",
  "/account/settings/profile/__data.json",
  "/account/settings/profile?tab=accounts&message=Success",
  "/api/account/profile?userId=victim",
  "/workspace/subscriptions",
  "/workspace/subscriptions/__data.json",
  "/workspace/subscriptions/activities",
  "/workspace/subscriptions/activities/__data.json",
  "/api/workspace/young-event-subscriptions",
  "/api/workspace/young-organizer-subscriptions",
  "/api/workspace/young-notifications",
  "/api/workspace/young-event-subscriptions/demo-young-1",
  "/api/workspace/young-organizer-subscriptions/demo-young-organizer-1",
  "/api/workspace/subscriptions/current",
  "/_internal/shell-bootstrap",
  "/workspace/homeworks",
  "/workspace/homeworks/__data.json",
  "/workspace/exams",
  "/workspace/exams/__data.json",
  "/api/workspace/homeworks",
  "/api/community/section-homeworks?sectionId=101",
  "/api/community/section-homeworks/demo-homework-vectors",
  "/api/community/section-homeworks/audit?sectionId=101",
  "/catalog/sections/910001",
  "/catalog/rooms",
  "/catalog/rooms/__data.json",
  "/api/catalog/rooms/DEMO-101/map",
  "/api/catalog/rooms/images/demo-floor.svg",
  "/catalog/sections/910001/__data.json",
  "/catalog/sections",
  "/catalog/sections/__data.json",
  "/api/catalog/sections",
  "/catalog/courses",
  "/catalog/courses/__data.json",
  "/api/catalog/courses",
  "/catalog/courses/920001",
  "/catalog/courses/920001/__data.json",
  "/catalog/teachers/401",
  "/catalog/teachers/401/__data.json",
  "/api/catalog/sections/910001",
  "/_internal/catalog/sections/910001/viewer",
  "/api/community/descriptions?targetType=course&targetId=201",
  "/api/community/comments?targetType=section&targetId=101",
  "/api/community/comments/demo-comment-course-01",
  "/api/community/comments/demo-comment-course-01/replies",
  "/community/comments/demo-comment-course-01",
  "/community/comments/demo-comment-course-01/__data.json",
])("serves only demo locals and overrides caches at %s", async (path) => {
  const result = await request(path);
  expect(result.response.status).toBe(200);
  expect(result.locals.demo).toEqual({
    fixtureVersion: "workspace-v1",
    expiresAt: Date.now() + 900_000,
  });
  expect(result.locals.authUser).toBeNull();
  expect(result.locals.publicSsr).toBe(false);
  expect(result.resolve).toHaveBeenCalledOnce();
  expect(result.response.headers.get("cache-control")).toBe(
    "private, no-store",
  );
  expect(result.response.headers.get("cloudflare-cdn-cache-control")).toBe(
    "no-store",
  );
  expect(result.response.headers.get("x-life-public-navigation")).toBeNull();
  expect(result.response.headers.get("x-robots-tag")).toBe(
    "noindex, nofollow, noarchive",
  );
  expect(session).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
  expect(result.waitUntil).not.toHaveBeenCalled();
});

it.each([
  ["POST", "/workspace/todos?/createTodo"],
  ["POST", "/workspace/exams?/subscribe"],
  ["GET", "/workspace/exams/calendar.ics"],
  ["POST", "/api/workspace/todos"],
  ["POST", "/workspace/subscriptions?/subscribe"],
  ["PATCH", "/api/workspace/subscriptions"],
  ["DELETE", "/api/workspace/subscriptions"],
  ["POST", "/api/workspace/subscriptions/query"],
  ["POST", "/api/workspace/subscriptions/batch"],
  ["PUT", "/api/workspace/young-event-subscriptions/demo-young-1"],
  [
    "PUT",
    "/api/workspace/young-organizer-subscriptions/demo-young-organizer-1",
  ],
  [
    "POST",
    "/api/workspace/young-notifications/demo-young-notification-change-01/read",
  ],
  ["POST", "/catalog/sections/910001?/subscribe"],
  ["POST", "/api/community/comments"],
  ["POST", "/api/community/comments/demo-comment-course-01/replies"],
  ["PATCH", "/api/community/comments/demo-comment-course-01"],
  ["DELETE", "/api/community/comments/demo-comment-course-01"],
  ["POST", "/api/community/comments/demo-comment-course-01/reactions"],
  ["DELETE", "/api/community/comments/demo-comment-course-01/reactions"],
  ["POST", "/workspace/homeworks?/createHomework"],
  ["POST", "/api/community/section-homeworks"],
  ["PATCH", "/api/community/section-homeworks/demo-homework-vectors"],
  ["DELETE", "/api/community/section-homeworks/demo-homework-vectors"],
  ["POST", "/api/community/section-homeworks/demo-homework-vectors/completion"],
  ["POST", "/api/community/descriptions"],
  ["GET", "/catalog/sections/910001/calendar.ics"],
  ["GET", "/catalog/sections/%39%31%30%30%30%31"],
  ["GET", "/catalog/sections/910001/__data.json/__data.json"],
  ["GET", "/api/catalog/sections/910001/private"],
  ["PATCH", "/api/workspace/todos/real-id"],
  ["DELETE", "/api/workspace/todos/real-id"],
  ["POST", "/api/workspace/todos/batch"],
  ["GET", "/api/catalog/links/real-id/visit"],
  ["GET", "/admin/users"],
  ["POST", "/api/graphql"],
  ["POST", "/api/mcp"],
  ["GET", "/oauth/authorize"],
  ["POST", "/api/uploads"],
  ["GET", "/api/calendar/private.ics"],
  ["POST", "/catalog/rooms"],
  ["POST", "/catalog/sections"],
  ["PATCH", "/api/catalog/sections"],
  ["GET", "/catalog/sections/__data.json/__data.json"],
  ["GET", "/api/catalog/sections/calendar.ics"],
  ["POST", "/catalog/courses"],
  ["PATCH", "/api/catalog/courses"],
  ["GET", "/catalog/courses/__data.json/__data.json"],
  ["GET", "/metrics"],
  ["HEAD", "/account/settings/unknown"],
  ["GET", "/account/settings"],
  ["GET", "/account/settings?tab=profile"],
  ["GET", "/account/settings/accounts"],
  ["GET", "/account/settings/security"],
  ["GET", "/account/settings/preferences"],
  ["GET", "/account/settings/authorizations"],
  ["GET", "/account/settings/danger"],
  ["GET", "/account/settings/profile/unknown"],
  ["GET", "/account/settings/profile/__data.json/__data.json"],
  ["POST", "/account/settings/profile?/updateProfile"],
  ["POST", "/account/settings/profile?/linkAccount"],
  ["POST", "/api/account/profile"],
  ["PATCH", "/api/account/profile"],
  ["GET", "/search/__data.json/__data.json"],
  ["GET", "/api/search/private"],
  ...["/search", "/search/__data.json", "/api/search"].flatMap((path) =>
    ["POST", "PUT", "PATCH", "DELETE"].map((method) => [method, path]),
  ),
  ["GET", "/community/users/sample-xia/private"],
  ["GET", "/community/users/sample-xia/__data.json/__data.json"],
  ["GET", "/api/community/users/sample-xia/private"],
  ["GET", "/terms/__data.json/__data.json"],
  ["GET", "/privacy/private"],
  ["GET", "/usage/mcp/private"],
  ["GET", "/api/docs/tag/catalog-section/__data.json/__data.json"],
  ["GET", "/api/docs/unknown"],
  ["GET", "/api/openapi/__data.json"],
  ["POST", "/community/users/sample-xia"],
  ["PATCH", "/api/community/users/sample-qiu"],
  ["POST", "/terms"],
  ["POST", "/usage/mcp"],
  ["POST", "/api/docs/tag/catalog-section"],
  ["POST", "/api/openapi"],
])(
  "rejects %s %s before session, resolver and persistent telemetry",
  async (method, path) => {
    const result = await request(path, method);
    expect(result.response.status).toBe(403);
    expect(result.resolve).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
    expect(result.waitUntil).not.toHaveBeenCalled();
    if (method === "HEAD") expect(await result.response.text()).toBe("");
  },
);

it.each([
  "/account/settings/profile",
  "/api/account/profile",
  "/search",
  "/search/__data.json",
  "/api/search?q=algebra&scope=workspace",
  ...publicReadingPaths,
])("allows HEAD without resolving a real session at %s", async (path) => {
  const result = await request(path, "HEAD");
  expect(result.response.status).toBe(200);
  expect(result.locals.authUser).toBeNull();
  expect(result.resolve).toHaveBeenCalledOnce();
  expect(session).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
});

it.each([
  "/community/users/sample-xia",
  "/terms",
  "/privacy",
  "/guides/markdown-support",
  "/usage/mcp?client=other",
  "/api-docs",
  "/api/docs/tag/catalog-section",
])(
  "retires expired public HTML without reading an ordinary session at %s",
  async (path) => {
    vi.advanceTimersByTime(900_001);
    const result = await request(path, "GET", { accept: "text/html" });
    expect(result.response.status).toBe(303);
    expect(result.response.headers.get("location")).toBe("/account/sign-in");
    expect(result.response.headers.get("cache-control")).toBe(
      "private, no-store",
    );
    expect(result.serialize).toHaveBeenCalledExactlyOnceWith(
      "life-ustc.demo",
      "",
      {
        path: "/",
        maxAge: 0,
        httpOnly: true,
        sameSite: "lax",
        secure: true,
      },
    );
    expect(result.response.headers.get("set-cookie")).toBe(
      "life-ustc.demo=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    );
    expect(result.resolve).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
    expect(result.waitUntil).not.toHaveBeenCalled();
  },
);

it.each([
  "/community/users/sample-xia/__data.json",
  "/api/community/users/sample-qiu",
  "/terms/__data.json",
  "/api/docs/tag/catalog-section/__data.json",
  "/api/openapi",
])("rejects expired public data instead of redirecting at %s", async (path) => {
  vi.advanceTimersByTime(900_001);
  const result = await request(path, "GET", { accept: "text/html" });
  expect(result.response.status).toBe(401);
  expect(await result.response.json()).toEqual({
    error: "DEMO_SESSION_INVALID",
  });
  expect(result.resolve).not.toHaveBeenCalled();
  expect(session).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
  expect(result.waitUntil).not.toHaveBeenCalled();
});

it("rejects invalid and mixed identities without resolving a real session", async () => {
  for (const [cookie, status] of [
    ["life-ustc.demo=invalid", 401],
    [`life-ustc.demo=${token}; better-auth.session_token=real`, 403],
  ] as const) {
    const result = await request("/api/workspace/todos", "GET", { cookie });
    expect(result.response.status).toBe(status);
    expect(result.resolve).not.toHaveBeenCalled();
    expect(session).not.toHaveBeenCalled();
    expect(persist).not.toHaveBeenCalled();
  }
});

it("bypasses both public cache admission gates even for an invalid cookie", () => {
  for (const path of [
    "/",
    "/account/sign-in",
    "/catalog/courses",
    "/catalog/links",
    "/privacy",
  ]) {
    const incoming = new Request(`https://life.test${path}`, {
      headers: { cookie: "life-ustc.demo=invalid" },
    });
    expect(resolvePublicSsrMode(incoming)).toBeNull();
    expect(shouldRoutePublicSsrCache(incoming, "page")).toBe(false);
  }
});

it("allows only same-origin locale-cookie updates", async () => {
  expect(
    (await request("/api/account/preferences", "POST")).response.status,
  ).toBe(403);
  const result = await request("/api/account/preferences", "POST", {
    origin: "https://life.test",
  });
  expect(result.response.status).toBe(200);
  expect(session).not.toHaveBeenCalled();
  expect(persist).not.toHaveBeenCalled();
});

it.each([false, true])(
  "transforms the first head chunk with analytics disabled=%s",
  async (demo) => {
    const result = await request(
      demo ? "/workspace/subscriptions" : "/account/sign-in",
      "GET",
      demo ? {} : { cookie: "" },
    );
    const transform = result.resolve.mock.calls[0][1]?.transformPageChunk;
    expect(transform).toBeTypeOf("function");
    if (!transform) throw new Error("Missing page transform");
    const head = await transform({
      html: '<!doctype html><html lang="zh-CN"><head>%life.analytics%',
      done: false,
    });
    const tail = await transform({
      html: "</head><body><script>window.ready = true;</script></body></html>",
      done: true,
    });
    expect(head).not.toContain("%life.analytics%");
    expect(tail).not.toContain("googletagmanager.com");
    expect(tail).toMatch(/<script nonce="[^"]+">window.ready/);
    if (demo) {
      expect(head).not.toContain("<script");
      expect(head).not.toContain("googletagmanager.com");
    } else {
      expect(head).toContain(
        "https://www.googletagmanager.com/gtag/js?id=G-JNK35J2Q3R",
      );
      expect(head?.match(/<script nonce="[^"]+"/g)).toHaveLength(2);
      expect(new Set(`${head}${tail}`.match(/nonce="[^"]+"/g)).size).toBe(1);
    }
  },
);

it("defers introduction modules until paint using the page script nonce", async () => {
  const result = await request("/catalog/sections/[jwId]/introduction", "GET", {
    cookie: "",
  });
  const options = result.resolve.mock.calls[0][1];
  const preload = options?.preload;
  const transform = options?.transformPageChunk;
  if (!preload || !transform)
    throw new Error("Missing introduction render options");
  expect(preload({ type: "js", path: "/_app/immutable/entry/start.js" })).toBe(
    true,
  );
  expect(
    preload({ type: "js", path: "/_app/immutable/nodes/section.js" }),
  ).toBe(false);
  const html = await transform({ html: "<head></head>", done: true });
  expect(html).toMatch(/<script nonce="[^"]+">/);
  expect(html).toContain("largest-contentful-paint");
  expect(html).toContain("/_app/immutable/nodes/section.js");
  expect(html).not.toContain("/_app/immutable/entry/start.js");
});
