import { AsyncLocalStorage } from "node:async_hooks";
import { registerCloudflareRuntimeCleanup } from "@/lib/adapters/cloudflare-runtime";
import { setRuntimeIssueRecorder } from "@/lib/log/app-log-emitter";
import {
  type AccountActivity,
  requestActivity,
} from "@/lib/metrics/account-activity";
import {
  getAccountReachWriter,
  writeAccountCreatedAnalytics,
  writeFeatureOperationAnalytics,
  writeRuntimeIssueAnalytics,
} from "@/lib/metrics/analytics-engine";
import type { FeatureOperationDimensions } from "@/lib/metrics/feature-operation-labels";

const MAX_EVENTS = 256;
// Leave headroom in the shared invocation budget for existing runtime points.
const MAX_FEATURE_ANALYTICS_POINTS = 32;
const MAX_RUNTIME_ISSUE_ANALYTICS_POINTS = 16;
type ObservationContext = {
  activity: ReturnType<typeof requestActivity>;
  accountActivity?: Map<string, number>;
  hasError: boolean;
  count: number;
  dropped: number;
  featureAnalyticsPoints: number;
  runtimeIssueAnalyticsPoints: number;
  userId?: string;
  authMode?: "session" | "oauth";
};
const globalForObservability = globalThis as typeof globalThis & {
  __lifeUstcObservabilityStorage?: AsyncLocalStorage<ObservationContext>;
};
// Wrangler bundles the Worker entry and the generated SvelteKit server
// separately. Both must see the same context so verified identity set by
// SvelteKit reaches the feature event collected by the Worker entry.
const storage =
  globalForObservability.__lifeUstcObservabilityStorage ??
  new AsyncLocalStorage<ObservationContext>();
globalForObservability.__lifeUstcObservabilityStorage = storage;

/** Reuse an already verified identity; this never resolves authentication. */
export function identifyObservedUser(
  userId: string,
  authMode: "session" | "oauth",
  clientId?: string,
) {
  const context = storage.getStore();
  if (!context) return;
  Object.assign(context, { userId, authMode });
  if (
    context.activity === "unmarked_sync" &&
    authMode === "oauth" &&
    clientId === "life-ustc-ios"
  ) {
    context.activity = "background";
  }
}

function activitySource(context?: ObservationContext): AccountActivity {
  return !context || context.activity === "unmarked_sync"
    ? "interactive"
    : context.activity;
}

export function recordAccountRegistration(userId: string) {
  writeAccountCreatedAnalytics(userId, activitySource(storage.getStore()));
}

function reserveEvent(context: ObservationContext) {
  if (context.count >= MAX_EVENTS) {
    context.dropped += 1;
    if (context.dropped === 1)
      console.warn(
        JSON.stringify({
          event: "observability.events-dropped",
          limit: MAX_EVENTS,
        }),
      );
    return false;
  }
  context.count += 1;
  return true;
}

export function collectFeatureEvent(
  event: FeatureOperationDimensions & {
    durationMs: number;
    userId?: string | null;
  },
  options?: { requireIdentifiedUser?: boolean },
) {
  const context = storage.getStore();
  if (!context) return;
  const { userId: explicitUserId, ...dimensions } = event;
  const userId =
    explicitUserId ??
    (event.authMode === "unknown" ? context.userId : null) ??
    null;
  if (options?.requireIdentifiedUser && userId === null) return;
  if (!reserveEvent(context)) return;
  if (userId && context.accountActivity) {
    const occurredAt = Date.now();
    const previous = context.accountActivity.get(userId) ?? 0;
    if (occurredAt > previous) context.accountActivity.set(userId, occurredAt);
  }

  if (
    event.feature !== "account.activity" &&
    context.featureAnalyticsPoints < MAX_FEATURE_ANALYTICS_POINTS
  ) {
    context.featureAnalyticsPoints += 1;
    const authMode =
      event.authMode === "unknown" && userId === context.userId
        ? (context.authMode ?? event.authMode)
        : event.authMode;
    try {
      writeFeatureOperationAnalytics({ ...dimensions, authMode });
    } catch {
      /* Analytics is best-effort and must preserve the application result. */
    }
  }
}

function collectRuntimeIssue(
  context: ObservationContext,
  issue: { level: "warn" | "error"; event: string; status: number | null },
) {
  if (!reserveEvent(context)) return;
  if (issue.level === "error") context.hasError = true;
  if (
    context.runtimeIssueAnalyticsPoints < MAX_RUNTIME_ISSUE_ANALYTICS_POINTS
  ) {
    context.runtimeIssueAnalyticsPoints += 1;
    try {
      writeRuntimeIssueAnalytics(issue);
    } catch {
      /* Issue analytics is best-effort. */
    }
  }
}

/** Analytics Engine receives the issue category and status class. */
setRuntimeIssueRecorder((level, payload) => {
  const context = storage.getStore();
  if (!context || (level !== "warn" && level !== "error")) return;
  const event =
    payload.event ??
    (level === "error" ? "application.error" : "application.warning");
  if (
    typeof event !== "string" ||
    !/^[a-z][a-z0-9._-]{0,95}$/.test(event) ||
    event.startsWith("observability.") ||
    event.startsWith("analytics-engine.") ||
    event === "feature.operation.finish"
  )
    return;
  collectRuntimeIssue(context, {
    level,
    event,
    status:
      typeof payload.status === "number" &&
      Number.isInteger(payload.status) &&
      payload.status >= 100 &&
      payload.status <= 599
        ? payload.status
        : null,
  });
});

/** Bounded request recording, outside the business transaction and response. */
export function runWithObservability<T>(
  run: () => T | Promise<T>,
  origin: Request | "queue.unhandled" | "scheduled.unhandled",
): Promise<T> {
  if (storage.getStore()) return Promise.resolve().then(run);
  const publisher = getAccountReachWriter();
  const accountActivity = publisher ? new Map<string, number>() : undefined;
  const context: ObservationContext = {
    activity:
      typeof origin === "string" ? "background" : requestActivity(origin),
    accountActivity,
    hasError: false,
    count: 0,
    dropped: 0,
    featureAnalyticsPoints: 0,
    runtimeIssueAnalyticsPoints: 0,
  };
  if (publisher && accountActivity) {
    // One point per verified account, including late streaming observations.
    registerCloudflareRuntimeCleanup(() => {
      for (const [userId, occurredAt] of accountActivity) {
        publisher("active", userId, occurredAt, activitySource(context));
      }
    });
  }
  return storage.run(context, async () => {
    try {
      return await run();
    } catch (error) {
      const status =
        typeof error === "object" && error !== null && "status" in error
          ? error.status
          : undefined;
      if (!context.hasError && !(typeof status === "number" && status < 500)) {
        collectRuntimeIssue(context, {
          level: "error",
          event: typeof origin === "string" ? origin : "request.unhandled",
          status:
            typeof status === "number" &&
            Number.isInteger(status) &&
            status <= 599
              ? status
              : 500,
        });
      }
      throw error;
    }
  });
}
