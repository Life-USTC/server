import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type CloudflareAnalyticsEngineDataPoint,
  runWithCloudflareRuntimeEnv,
} from "@/lib/adapters/cloudflare-runtime";
import {
  ACTIVITY_HEADER,
  type ClientActivity,
} from "@/lib/metrics/activity-header";
import { writeAccountReachCoverage } from "@/lib/metrics/analytics-engine";
import {
  observeHttpFeature,
  observeUnmappedHttpActivity,
} from "@/lib/metrics/feature-http-operation";
import { SHELL_BOOTSTRAP_PATH } from "@/lib/navigation/internal-routes";
import { PUBLIC_NAVIGATION_REFRESH_HEADER } from "@/lib/shell/public-navigation-contract";
import {
  collectFeatureEvent,
  identifyObservedUser,
  recordAccountRegistration,
  runWithObservability,
} from "./observability-context";

const userId = "test-fixture-account";
const iosClientId = "life-ustc-ios";
const inboxPath = "/api/workspace/notifications";
const qqPath = `${inboxPath}/qq`;
const overviewPath = "/api/workspace/overview/actionable";

function captureAnalytics(env: Record<string, string> = {}) {
  const points: CloudflareAnalyticsEngineDataPoint[] = [];
  const runtime = {
    NODE_ENV: "production",
    ACCOUNT_ACTIVITY_KEY: "a".repeat(64),
    ANALYTICS: {
      writeDataPoint: (point: CloudflareAnalyticsEngineDataPoint) =>
        points.push(point),
    },
    ...env,
  };
  return {
    points,
    run<T>(
      origin: Request | "scheduled.unhandled",
      handle: () => T | Promise<T>,
    ) {
      return runWithCloudflareRuntimeEnv(runtime, () =>
        runWithObservability(handle, origin),
      );
    },
  };
}

function productRequest(path: string, hint?: ClientActivity) {
  const request = new Request(new URL(path, "https://example.org"), {
    headers: path.startsWith("/api/")
      ? { authorization: "Bearer verified-by-handler" }
      : { cookie: "better-auth.session_token=verified-by-handler" },
  });
  if (hint) request.headers.set(ACTIVITY_HEADER, hint);
  return request;
}

const recordAccountActivity = () =>
  collectFeatureEvent({
    authMode: "unknown",
    durationMs: 0,
    errorClass: "none",
    feature: "account.activity",
    operation: "get",
    outcome: "success",
    protocol: "rest",
    surface: "unknown",
  });

function pointsFor(
  points: CloudflareAnalyticsEngineDataPoint[],
  family: string,
) {
  return points.filter((point) => point.blobs?.[0] === family);
}

function expectExclusions(
  points: CloudflareAnalyticsEngineDataPoint[],
  reason: "qq_poll" | "background" | "development",
  kinds: ("active" | "registered")[] = ["active"],
) {
  assert.deepEqual(pointsFor(points, "account_reach_v2"), []);
  const exclusions = pointsFor(points, "account_activity_excluded_v1");
  assert.deepEqual(
    exclusions.map((point) => point.blobs),
    kinds.map((kind) => ["account_activity_excluded_v1", reason, kind]),
  );
  for (const point of exclusions) {
    assert.deepEqual(point.doubles, [1]);
    assert.deepEqual(point.indexes, [`account-excluded:${reason}`]);
    assert(!JSON.stringify(point).includes(userId));
  }
}

test("QQ notification delivery counts once separately and manual inbox stays active", async () => {
  for (const hint of [undefined, "background", "interactive"] as const) {
    const { points, run } = captureAnalytics();
    const request = productRequest(qqPath, hint);
    const response = await run(request, () =>
      observeHttpFeature(request, undefined, () => {
        identifyObservedUser(userId, "oauth", "life-ustc-qq");
        recordAccountActivity();
        return Response.json({ items: [] });
      }),
    );
    assert.deepEqual(await response.json(), { items: [] });
    expectExclusions(points, "qq_poll");
    const [operation] = pointsFor(points, "feature_operation_v1");
    assert.equal(operation.blobs?.[1], "workspace.notification");
    assert.equal(operation.blobs?.[5], "oauth");
  }

  const { points, run } = captureAnalytics();
  const request = productRequest(inboxPath);
  const response = await run(request, () =>
    observeHttpFeature(request, undefined, () => {
      identifyObservedUser(userId, "oauth", "life-ustc-qq");
      return Response.json([]);
    }),
  );
  await response.text();
  assert.deepEqual(pointsFor(points, "account_activity_excluded_v1"), []);
  assert.deepEqual(
    pointsFor(points, "account_reach_v2").map((point) => point.blobs?.[1]),
    ["active"],
  );
});

test("the shell bootstrap counts only confirmed interactive requests with a verified account", async () => {
  for (const [hint, verified] of [
    [undefined, true],
    ["background", true],
    ["interactive", true],
    ["interactive", false],
  ] as const) {
    const { points, run } = captureAnalytics();
    const request = productRequest(SHELL_BOOTSTRAP_PATH, hint);
    const response = await run(request, () =>
      observeUnmappedHttpActivity(request, SHELL_BOOTSTRAP_PATH, false, () => {
        if (verified) identifyObservedUser(userId, "session");
        return Response.json({ viewer: verified ? { id: userId } : null });
      }),
    );
    await response.text();
    if (hint !== "interactive") {
      expectExclusions(points, "background");
    } else {
      assert.deepEqual(pointsFor(points, "account_activity_excluded_v1"), []);
      assert.equal(
        pointsFor(points, "account_reach_v2").length,
        Number(verified),
      );
    }
  }
});

test("untagged iOS refreshes are excluded without affecting deliberate iOS and other clients", async () => {
  for (const [path, clientId, hint, counts] of [
    [overviewPath, iosClientId, undefined, false],
    ["/api/account/profile", iosClientId, undefined, false],
    [
      "/api/workspace/subscriptions/current?page=1",
      iosClientId,
      undefined,
      false,
    ],
    [inboxPath, iosClientId, undefined, true],
    [overviewPath, iosClientId, "background", false],
    [overviewPath, iosClientId, "interactive", true],
    [overviewPath, "life-ustc-cli", undefined, true],
    [overviewPath, "life-ustc-cli", "background", false],
  ] as const) {
    const { points, run } = captureAnalytics();
    const request = productRequest(path, hint);
    const response = await run(request, () =>
      observeHttpFeature(request, undefined, () => {
        identifyObservedUser(userId, "oauth", clientId);
        return Response.json({});
      }),
    );
    await response.text();
    if (counts) {
      assert.deepEqual(pointsFor(points, "account_activity_excluded_v1"), []);
      assert.equal(pointsFor(points, "account_reach_v2").length, 1);
    } else {
      expectExclusions(points, "background");
    }
  }
});

test("a cache refresh of the current navigation data is recorded as background", async () => {
  const { points, run } = captureAnalytics();
  const request = productRequest(
    "/catalog/sections/__data.json",
    "interactive",
  );
  request.headers.set(PUBLIC_NAVIGATION_REFRESH_HEADER, "1");
  const response = await run(request, () =>
    observeHttpFeature(request, undefined, () => {
      identifyObservedUser(userId, "session");
      return Response.json({ type: "data", nodes: [] });
    }),
  );
  await response.text();
  expectExclusions(points, "background");
});

test("development overrides QQ and background rules and stays out of the registration cohort", async () => {
  const cases: {
    path: string;
    hint: ClientActivity;
    env: Record<string, string>;
  }[] = [
    { path: qqPath, hint: "development", env: {} },
    { path: qqPath, hint: "interactive", env: { NODE_ENV: "development" } },
    { path: inboxPath, hint: "background", env: { NODE_ENV: "test" } },
    {
      path: qqPath,
      hint: "background",
      env: {
        ACCOUNT_ACTIVITY_TEST_USER_IDS: `another-account, ${userId} ,third-account`,
      },
    },
  ];
  for (const { path, hint, env } of cases) {
    const { points, run } = captureAnalytics(env);
    const request = productRequest(path, hint);
    await run(request, () => {
      recordAccountRegistration(userId);
      identifyObservedUser(userId, "oauth");
      recordAccountActivity();
    });
    expectExclusions(points, "development", ["registered", "active"]);
    assert.deepEqual(
      pointsFor(points, "account_lifecycle_v1").map(
        (point) => point.blobs?.[1],
      ),
      ["created"],
    );
  }
});

test("development cookie requires the exact name and value", async () => {
  for (const [cookie, development] of [
    ["__Host-life-activity=development", true],
    ["prefix-__Host-life-activity=development", false],
    ["__Host-life-activity=development-other", false],
  ] as const) {
    const { points, run } = captureAnalytics();
    const request = productRequest(SHELL_BOOTSTRAP_PATH, "interactive");
    request.headers.append("cookie", `${cookie}; color-mode=dark`);
    await run(request, () => {
      recordAccountRegistration(userId);
      identifyObservedUser(userId, "session");
      recordAccountActivity();
    });
    if (development) {
      expectExclusions(points, "development", ["registered", "active"]);
    } else {
      assert.deepEqual(pointsFor(points, "account_activity_excluded_v1"), []);
      assert.equal(pointsFor(points, "account_reach_v2").length, 2);
    }
  }
});

test("coverage is a fixed count emitted only when the reach writer can run", async () => {
  const { points, run } = captureAnalytics();
  await run("scheduled.unhandled", writeAccountReachCoverage);
  assert.deepEqual(points, [
    {
      blobs: ["account_reach_coverage_v2"],
      doubles: [1],
      indexes: ["account-coverage"],
    },
  ]);

  const missingKey = captureAnalytics({ ACCOUNT_ACTIVITY_KEY: "" });
  await missingKey.run("scheduled.unhandled", writeAccountReachCoverage);
  assert.deepEqual(missingKey.points, []);
});

test("interactive registration and late streaming activity share one monthly tag", async () => {
  const { points, run } = captureAnalytics();
  const { promise: streamCanContinue, resolve: continueStream } =
    Promise.withResolvers<void>();
  const response = await run(productRequest(inboxPath), () => {
    recordAccountRegistration(userId);
    identifyObservedUser(userId, "oauth");
    return new Response(
      new ReadableStream({
        async start(controller) {
          await streamCanContinue;
          recordAccountActivity();
          recordAccountActivity();
          controller.enqueue(new TextEncoder().encode("ok"));
          controller.close();
        },
      }),
    );
  });
  assert.deepEqual(
    pointsFor(points, "account_reach_v2").map((point) => point.blobs?.[1]),
    ["registered"],
  );

  continueStream();
  assert.equal(await response.text(), "ok");
  const reach = pointsFor(points, "account_reach_v2");
  assert.deepEqual(
    reach.map((point) => point.blobs?.[1]),
    ["registered", "active"],
  );
  assert.deepEqual(reach[0].indexes, reach[1].indexes);
  assert.deepEqual(pointsFor(points, "account_activity_excluded_v1"), []);
});
