import { expect } from "@playwright/test";
import { PUBLIC_REST_SCOPES } from "@/lib/oauth/scope-registry";
import { test } from "../_shared/state-fixture";

const mutations = [
  ["POST", "/api/admin/suspensions"],
  ["POST", "/api/community/comments"],
  ["POST", "/api/community/descriptions"],
  ["POST", "/api/community/section-homeworks"],
  ["POST", "/api/workspace/bus-preferences"],
  ["POST", "/api/workspace/link-pins"],
  ["PATCH", "/api/workspace/subscriptions"],
  ["DELETE", "/api/workspace/subscriptions"],
  ["POST", "/api/workspace/todos"],
  ["POST", "/api/workspace/uploads"],
  ["PATCH", "/api/admin/comments/1"],
  ["PATCH", "/api/admin/descriptions/1"],
  ["DELETE", "/api/admin/homeworks/1"],
  ["PATCH", "/api/admin/suspensions/1"],
  ["PATCH", "/api/admin/users/1"],
  ["PATCH", "/api/community/comments/1"],
  ["DELETE", "/api/community/comments/1"],
  ["DELETE", "/api/community/comments/batch"],
  ["PATCH", "/api/community/section-homeworks/1"],
  ["DELETE", "/api/community/section-homeworks/1"],
  ["PUT", "/api/workspace/homeworks/completions"],
  ["POST", "/api/workspace/link-pins/batch"],
  ["PATCH", "/api/workspace/subscriptions/1"],
  ["POST", "/api/workspace/subscriptions/batch"],
  ["POST", "/api/workspace/subscriptions/import-codes"],
  ["PATCH", "/api/workspace/todos/1"],
  ["DELETE", "/api/workspace/todos/1"],
  ["PATCH", "/api/workspace/todos/batch"],
  ["DELETE", "/api/workspace/todos/batch"],
  ["PATCH", "/api/workspace/uploads/1"],
  ["DELETE", "/api/workspace/uploads/1"],
  ["POST", "/api/workspace/uploads/complete"],
  ["PUT", "/api/workspace/uploads/object"],
  ["PUT", "/api/workspace/young-event-subscriptions/1"],
  ["PUT", "/api/workspace/young-organizer-subscriptions/1"],
  ["POST", "/api/community/comments/1/reactions"],
  ["DELETE", "/api/community/comments/1/reactions"],
  ["PUT", "/api/workspace/homeworks/1/completion"],
  ["POST", "/api/workspace/young-notifications/1/read"],
] as const;

test.use({
  workerBindings: { E2E_DEBUG_AUTH: "0", E2E_WRITE_RATE_LIMIT: "limited" },
});
test("openapi.authenticated-mutation-rate-limits", {
  tag: "@OpenAPI/REST",
}, async ({
  rest: { db, origin },
  request,
  isolatedWorker,
  signAccessToken,
  run,
}) => {
  await run(async () => {
    const actor = await isolatedWorker.createActor({ isAdmin: true });
    const cookie = `${actor.cookie.name}=${actor.cookie.value}`;
    const clientId = crypto.randomUUID();
    const scopes = [...PUBLIC_REST_SCOPES];
    await db.oAuthClient.create({
      data: {
        clientId,
        name: "Mutation HTTP contract",
        scopes,
        redirectUris: ["https://client.example/callback"],
      },
    });
    const consent = await db.oAuthConsent.create({
      data: { clientId, userId: actor.id, scopes },
    });
    const token = await signAccessToken({
      clientId,
      userId: actor.id,
      grantId: consent.grantId,
      scopes,
      resource: `${origin}/api/auth`,
      issuedAt: Math.floor(Date.now() / 1000),
      expiresAt: Math.floor(Date.now() / 1000) + 300,
    });

    for (const [method, path] of mutations) {
      const credentials: Record<string, string>[] = [{}, { cookie }];
      if (!path.startsWith("/api/admin/"))
        credentials.push({ authorization: `Bearer ${token}` });
      for (const credential of credentials) {
        await request.clearCookies();
        const authenticated = Object.keys(credential).length > 0;
        const response = await request.fetch(path, {
          method,
          headers: {
            ...credential,
            accept: "application/json",
            origin,
            "content-type": "application/json",
          },
          data: { title: "must not reach the write" },
        });
        expect(
          response.status(),
          `${method} ${path}: ${await response.text()}`,
        ).toBe(authenticated ? 429 : 401);
      }
    }
  });
});
