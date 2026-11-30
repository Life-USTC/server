import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { Miniflare } from "miniflare";
import { parseConfigFileTextToJson } from "typescript";
import { expect } from "vitest";
import type { CloudflareRateLimiter } from "@/lib/adapters/cloudflare-runtime";
import {
  patchCalendarSubscriptionsRoute,
  postCalendarSubscriptionQueryRoute,
} from "@/lib/api/routes/calendar-subscriptions";
import { nodeProtocolTest } from "../shared/node-protocol-fixture";

function ownLimiterPlatform() {
  let platform: Miniflare | undefined;
  let starting: ReturnType<typeof start> | undefined;
  let closing: Promise<void> | undefined;

  async function start() {
    const config = parseConfigFileTextToJson(
      "wrangler.jsonc",
      await readFile(new URL("../../wrangler.jsonc", import.meta.url), "utf8"),
    ).config;
    const batch = config.ratelimits.find(
      (binding: { name: string }) =>
        binding.name === "USER_BATCH_WRITE_RATE_LIMITER",
    );
    expect(batch).toBeDefined();
    if (closing) throw new Error("Subscription limiter platform is closing");
    platform = new Miniflare({
      host: "127.0.0.1",
      port: 0,
      cf: false,
      workers: [
        {
          config: {
            name: "subscription-rate-contract",
            compatibilityDate: config.compatibility_date,
            manifest: {
              mainModule: "worker.mjs",
              modulesRoot: process.cwd(),
              modules: {
                "worker.mjs": { type: "esm", contents: "export default {}" },
              },
            },
            env: {
              USER_BATCH_WRITE_RATE_LIMITER: {
                type: "rate-limit",
                namespace: batch.namespace_id,
                simple: batch.simple,
              },
            },
          },
        },
      ],
    });
    const bindings = await platform.getBindings<{
      USER_BATCH_WRITE_RATE_LIMITER: CloudflareRateLimiter;
    }>();
    return { limiter: bindings.USER_BATCH_WRITE_RATE_LIMITER, batch };
  }

  return {
    initialize() {
      if (closing) throw new Error("Subscription limiter platform is closing");
      starting ??= start();
      return starting;
    },
    close() {
      closing ??= (async () => {
        // Abort native startup before joining its pending acquisition promise.
        const results = await Promise.allSettled([platform?.dispose()]);
        await starting?.catch(() => undefined);
        const failures = results.flatMap((result) =>
          result.status === "rejected" ? [result.reason] : [],
        );
        if (failures.length)
          throw new AggregateError(
            failures,
            "Subscription limiter cleanup failed",
          );
      })();
      return closing;
    },
  };
}

const it = nodeProtocolTest
  .extend<{
    limiterPlatform: ReturnType<typeof ownLimiterPlatform>;
  }>({
    limiterPlatform: async ({ isolatedDatabase, onTestFinished }, use) => {
      // Depend on the private database owner so it outlives proxy/request cleanup.
      void isolatedDatabase;
      const owned = ownLimiterPlatform();
      try {
        // Register teardown before a dependent starts any asynchronous allocation.
        await use(owned);
      } finally {
        try {
          await owned.close();
        } catch (error) {
          onTestFinished(() => {
            throw error;
          });
        }
      }
    },
  })
  .extend({
    protocolBindings: async ({ limiterPlatform }, use) => {
      const { limiter } = await limiterPlatform.initialize();
      await use({
        NODE_ENV: "test",
        USER_BATCH_WRITE_RATE_LIMITER: limiter,
      });
    },
  });

it("subscription.per-user-rate-limit", {
  tags: ["@Subscription/REST"],
  timeout: 60_000,
}, async ({ isolatedDatabase, protocolRuntime, limiterPlatform }) => {
  await protocolRuntime.run(async () => {
    const db = isolatedDatabase.owner;
    const { batch } = await limiterPlatform.initialize();
    const marker = crypto.randomUUID();
    const { users, tokens, section, second } = await db.$transaction(
      async (tx) => {
        const users: string[] = [];
        const tokens: string[] = [];
        for (let i = 0; i < 2; i++) {
          const user = await tx.user.create({
            data: {
              email: `rate-${marker}-${i}@example.test`,
              name: `Rate owner ${i}`,
            },
          });
          users.push(user.id);
          const token = crypto.randomUUID();
          tokens.push(token);
          await tx.session.create({
            data: {
              userId: user.id,
              sessionToken: token,
              expires: new Date(Date.now() + 60 * 60 * 1000),
            },
          });
        }
        const base = 1_600_000_000 + Math.floor(Math.random() * 10_000_000);
        const course = await tx.course.create({
          data: { jwId: base, code: `RATE-${marker}`, nameCn: "限流课程" },
        });
        const section = await tx.section.create({
          data: {
            jwId: base + 1,
            code: `RATE-${marker}.01`,
            courseId: course.id,
          },
        });
        const second = await tx.section.create({
          data: {
            jwId: base + 2,
            code: `RATE-${marker}.02`,
            courseId: course.id,
          },
        });
        return { users, tokens, section, second };
      },
    );
    const cookies = await protocolRuntime.request(async () => {
      const { getBetterAuthInstance } = await import("@/lib/auth/core");
      const auth = await getBetterAuthInstance().$context;
      const cookies: string[] = [];
      for (const token of tokens) {
        const encoder = new TextEncoder();
        const key = await crypto.subtle.importKey(
          "raw",
          encoder.encode(auth.secret),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"],
        );
        const signature = await crypto.subtle.sign(
          "HMAC",
          key,
          encoder.encode(token),
        );
        const value = encodeURIComponent(
          `${token}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`,
        );
        cookies.push(`${auth.authCookies.sessionToken.name}=${value}`);
      }
      return cookies;
    });
    async function invoke(
      handler: typeof patchCalendarSubscriptionsRoute,
      input: Request,
    ) {
      const response = await protocolRuntime.request(() => handler(input));
      // Finish the original response while the complete workflow still owns it.
      await response.text();
      return response;
    }
    const request = (owner: number, sectionId: number, query = false) =>
      new Request(
        `http://localhost:3000/api/workspace/subscriptions${query ? "/query" : ""}`,
        {
          method: query ? "POST" : "PATCH",
          headers: {
            cookie: cookies[owner],
            "content-type": "application/json",
          },
          body: JSON.stringify({ sectionIds: [sectionId] }),
        },
      );
    // The real binding resets at wall-clock minute boundaries. Reserve half a
    // window so the request sequence tests one quota, even when CI starts late.
    const periodMs = batch.simple.period * 1000;
    const remainingMs = periodMs - (Date.now() % periodMs);
    if (remainingMs < periodMs / 2) await delay(remainingMs + 100);
    const windowEpoch = Math.floor(Date.now() / periodMs);
    for (let i = 0; i < batch.simple.limit; i++) {
      expect(
        (await invoke(patchCalendarSubscriptionsRoute, request(0, section.id)))
          .status,
      ).toBe(200);
    }
    const rejected = await invoke(
      patchCalendarSubscriptionsRoute,
      request(0, second.id),
    );
    expect(
      Math.floor(Date.now() / periodMs),
      "The rate-limit request sequence must stay within one quota window",
    ).toBe(windowEpoch);
    expect(rejected.status).toBe(429);
    expect(rejected.headers.get("retry-after")).toBe(
      String(batch.simple.period),
    );
    expect(
      (
        await db.userSectionSubscription.findMany({
          where: { userId: users[0] },
        })
      ).map(({ sectionId }) => sectionId),
    ).toEqual([section.id]);
    expect(
      (
        await invoke(
          postCalendarSubscriptionQueryRoute,
          request(0, second.id, true),
        )
      ).status,
    ).toBe(200);
    expect(
      (await invoke(patchCalendarSubscriptionsRoute, request(1, second.id)))
        .status,
    ).toBe(200);
    expect(
      (
        await db.userSectionSubscription.findMany({
          where: { userId: users[1] },
        })
      ).map(({ sectionId }) => sectionId),
    ).toEqual([second.id]);
  });
});
