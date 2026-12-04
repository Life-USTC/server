import { expect } from "@playwright/test";
import { test } from "../_shared/state-fixture";

for (const mode of ["limited", "unavailable"] as const) {
  test.describe(mode, () => {
    test.use({
      workerBindings: { E2E_DEBUG_AUTH: "0", E2E_WRITE_RATE_LIMIT: mode },
    });
    test("openapi.rate-limit-accuracy-boundary", {
      tag: "@OpenAPI/REST",
    }, async ({ isolatedWorker, rest: { db, origin }, request, run }) => {
      await run(async () => {
        const actor = await isolatedWorker.createActor();
        const cookie = `${actor.cookie.name}=${actor.cookie.value}`;
        const denied = await request.fetch(`${origin}/api/workspace/todos`, {
          method: "POST",
          headers: { cookie, origin, "content-type": "application/json" },
          data: JSON.stringify({ title: "Do not persist this mutation" }),
        });
        expect(denied.status()).toBe(mode === "limited" ? 429 : 503);
        expect(denied.headers()["retry-after"]).toBe("60");
        for (const name of Object.keys(denied.headers()))
          expect(name).not.toMatch(
            /(?:rate.?limit.*(?:remaining|reset|quota)|quota)/i,
          );
        expect(Object.keys(await denied.json())).toEqual(["error"]);
        expect(await db.todo.count({ where: { userId: actor.id } })).toBe(0);
        const section = await db.section.findFirstOrThrow({
          where: { semesterId: { not: null }, retiredAt: null },
        });
        for (const utility of [
          {
            path: "/api/account/preferences",
            body: { locale: "en-us" },
            authenticated: false,
          },
          {
            path: "/api/catalog/sections/match-codes",
            body: { codes: [section.code], semesterId: section.semesterId },
            authenticated: false,
          },
          {
            path: "/api/workspace/subscriptions/query",
            body: { sectionIds: [section.id], semesterId: section.semesterId },
            authenticated: true,
          },
        ]) {
          const response = await request.fetch(`${origin}${utility.path}`, {
            method: "POST",
            headers: {
              ...(utility.authenticated ? { cookie } : {}),
              origin,
              "content-type": "application/json",
            },
            data: JSON.stringify(utility.body),
          });
          expect(response.status(), await response.text()).toBe(200);
        }
        const session = await request.fetch(`${origin}/api/auth/get-session`, {
          headers: { cookie },
        });
        expect(session.status()).toBe(200);
        expect((await session.json()).user.id).toBe(actor.id);
      });
    });
  });
}
