import { normalizeApiRouteFamilyPath } from "@/lib/log/api-observability-path";
import { logAppEvent } from "@/lib/log/app-logger";
import { elapsedMs } from "@/lib/log/observability-clock";
import { shouldLogSuccessfulRequest } from "@/lib/log/request-log-sampling";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import {
  writeScheduledTaskAnalytics,
  writeWorkerRequestAnalytics,
} from "@/lib/metrics/analytics-engine";

export const INTERNAL_REQUEST_ID_HEADER = "x-life-ustc-request-id";
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EdgeRequestClass =
  | "catalog-redirect"
  | "dynamic"
  | "legacy-redirect"
  | "public-not-found"
  | "public-ssr-cache";

export type EdgeCacheOutcome =
  | "bypass"
  | "dynamic"
  | "hit"
  | "miss"
  | "revalidated"
  | "stale"
  | "unknown"
  | "updating";

const SAFE_STATIC_PUBLIC_ROUTES = new Set([
  "/api-docs",
  "/guides/markdown-support",
  "/privacy",
  "/terms",
  "/usage/bot",
  "/usage/cli",
  "/usage/mcp",
  "/usage/mobile",
]);

const CATALOG_DETAIL_ROUTE = /^\/catalog\/(courses|sections|teachers)\/[^/]+$/;
const CATALOG_LIST_ROUTE = /^\/catalog\/(courses|sections|teachers)$/;
const SAFE_CACHE_OUTCOMES = new Set<EdgeCacheOutcome>([
  "bypass",
  "dynamic",
  "hit",
  "miss",
  "revalidated",
  "stale",
  "updating",
]);

export type WorkerQueue =
  | "account-activity"
  | "audit"
  | "audit-dead-letter"
  | "calendar"
  | "calendar-dead-letter"
  | "unknown";
export type WorkerQueueCompletionOutcome =
  | "error"
  | "partial"
  | "retry"
  | "success";

export function resolveWorkerQueue(queue: string): WorkerQueue {
  if (queue === "life-ustc-account-activity") return "account-activity";
  if (queue === "life-ustc-audit-log-write") return "audit";
  if (queue === "life-ustc-calendar-export-rebuild") return "calendar";
  if (queue === "life-ustc-audit-log-write-dlq") return "audit-dead-letter";
  if (queue === "life-ustc-calendar-export-rebuild-dlq") {
    return "calendar-dead-letter";
  }
  return "unknown";
}

export function getTrustedRequestId(request: Request) {
  const requestId = request.headers.get(INTERNAL_REQUEST_ID_HEADER);
  return requestId && REQUEST_ID_PATTERN.test(requestId)
    ? requestId
    : undefined;
}

export function setTrustedRequestIdHeader(headers: Headers, requestId: string) {
  headers.delete("x-request-id");
  headers.delete(INTERNAL_REQUEST_ID_HEADER);
  headers.set(INTERNAL_REQUEST_ID_HEADER, requestId);
}

export function normalizePublicSsrObservedRoute(pathname: string) {
  if (pathname === "/account/sign-in") return "/account/sign-in";
  const detail = CATALOG_DETAIL_ROUTE.exec(pathname);
  if (detail) return `/catalog/${detail[1]}/:id`;
  if (CATALOG_LIST_ROUTE.test(pathname)) return pathname;
  if (pathname === "/api/docs" || pathname.startsWith("/api/docs/")) {
    return "/api/docs/:page";
  }
  if (SAFE_STATIC_PUBLIC_ROUTES.has(pathname)) return pathname;
  return "public-page";
}

/**
 * The dynamic Worker branch uses the same bounded route vocabulary as the
 * public branch. Keep this helper separate so that its caller makes the
 * dynamic-vs-cache attribution explicit without ever retaining path IDs.
 */
export function normalizeWorkerObservedRoute(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0] ?? pathname;
  if (path === "/api" || path.startsWith("/api/")) {
    return normalizeApiRouteFamilyPath(path);
  }
  return normalizePublicSsrObservedRoute(path);
}

export function resolveEdgeCacheOutcome(response: Response): EdgeCacheOutcome {
  const outcome = response.headers.get("cf-cache-status")?.toLowerCase();
  return outcome && SAFE_CACHE_OUTCOMES.has(outcome as EdgeCacheOutcome)
    ? (outcome as EdgeCacheOutcome)
    : "unknown";
}

type EdgeObservationFailurePhase =
  | "analytics"
  | "request-id"
  | "sampling"
  | "finish-log";

function logEdgeObservationFailure(
  input: {
    request: Request;
    requestClass: EdgeRequestClass;
    requestId: string;
    route: string;
  },
  phase: EdgeObservationFailurePhase,
  error: unknown,
) {
  try {
    logAppEvent("error", "edge.request.observation.error", {
      errorName: getSafeErrorName(error),
      event: "edge.request.observation.error",
      failurePhase: phase,
      method: input.request.method,
      requestClass: input.requestClass,
      requestId: input.requestId,
      route: input.route,
      source: "worker-entrypoint",
    });
  } catch {
    // Observability must never change the response or throw on its own.
  }
}

function isImmutableResponseHeadersError(error: unknown) {
  // Workers does not expose a structured error code for immutable Headers.
  // Match the runtime's TypeError name and stable message fragment, including
  // errors crossing an isolate/realm boundary where instanceof is false.
  const message =
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : undefined;
  return (
    getSafeErrorName(error) === "TypeError" &&
    message?.toLowerCase().includes("immutable") === true
  );
}

export function responseWithRequestId(response: Response, requestId: string) {
  try {
    response.headers.set("x-request-id", requestId);
    return response;
  } catch (error) {
    if (!isImmutableResponseHeadersError(error)) throw error;
    if (response.body?.locked || response.bodyUsed) {
      throw new TypeError("Response body is locked or disturbed.");
    }
    // Passing the original Response as init is the Workers-supported way to
    // retain platform fields (cf, encodeBody, webSocket) and multi-value
    // Set-Cookie headers while transferring ownership of the same body stream.
    const wrapped = new Response(response.body, response);
    wrapped.headers.set("x-request-id", requestId);
    return wrapped;
  }
}

export function observedEdgeResponse(input: {
  cacheOutcome: EdgeCacheOutcome;
  request: Request;
  requestClass: EdgeRequestClass;
  requestId: string;
  response: Response;
  route: string;
  startMs: number;
}) {
  // Keep ownership of the body with the response returned by the application.
  // Constructing another Response around an already wrapped SvelteKit body can
  // make the runtime cancel/restart a valid response while edge telemetry is
  // being recorded. Keep the mutable-response fast path; if a platform
  // response is immutable, the fallback transfers the original body stream
  // without cloning or teeing it.
  let response = input.response;
  try {
    response = responseWithRequestId(response, input.requestId);
  } catch (error) {
    logEdgeObservationFailure(input, "request-id", error);
  }

  // Scrapes must not record themselves as page traffic or recursively persist
  // exporter failures as application issues. Prometheus tracks scrape health.
  const pathname = new URL(input.request.url).pathname;
  if (pathname === "/metrics") return response;

  let ioObservedDurationMs = 0;
  try {
    ioObservedDurationMs = elapsedMs(input.startMs);
    if (input.requestClass === "public-ssr-cache") {
      // The outer response is personalized after the shared SSR cache lookup.
      response.headers.append(
        "Server-Timing",
        `worker;dur=${Math.round(ioObservedDurationMs)}`,
      );
    }
  } catch (error) {
    logEdgeObservationFailure(input, "sampling", error);
  }

  try {
    writeWorkerRequestAnalytics({
      sectionDetailPage:
        input.request.method === "GET" &&
        /^\/catalog\/sections\/\d+(?:\/(?:overview|introduction|schedule|calendar|comments|exams|homework|teachers))?\/?$/.test(
          pathname,
        ),
      cacheOutcome: input.cacheOutcome,
      durationMs: ioObservedDurationMs,
      method: input.request.method,
      requestClass: input.requestClass,
      route: input.route,
      status: response.status,
    });
  } catch (error) {
    logEdgeObservationFailure(input, "analytics", error);
  }

  let shouldLog = false;
  try {
    shouldLog = shouldLogSuccessfulRequest({
      durationMs: ioObservedDurationMs,
      requestId: input.requestId,
      samplePercent: 10,
      status: response.status,
    });
  } catch (error) {
    logEdgeObservationFailure(input, "sampling", error);
  }
  if (!shouldLog) return response;

  try {
    logAppEvent(
      response.status >= 500 ? "error" : "info",
      "edge.request.finish",
      {
        cacheOutcome: input.cacheOutcome,
        event: "edge.request.finish",
        ioObservedDurationMs,
        method: input.request.method,
        requestClass: input.requestClass,
        requestId: input.requestId,
        route: input.route,
        source: "worker-entrypoint",
        status: response.status,
      },
    );
  } catch (error) {
    logEdgeObservationFailure(input, "finish-log", error);
  }
  return response;
}

export function logWorkerFetchError(input: {
  error: unknown;
  ioObservedDurationMs: number;
  requestId: string;
}) {
  logAppEvent(
    "error",
    "worker.fetch.error",
    {
      event: "worker.fetch.error",
      ioObservedDurationMs: input.ioObservedDurationMs,
      outcome: "error",
      requestId: input.requestId,
      source: "worker-entrypoint",
    },
    input.error,
  );
}

export function logWorkerQueueFinish(input: {
  ioObservedDurationMs: number;
  messageCount: number;
  outcome?: WorkerQueueCompletionOutcome;
  queue: Exclude<WorkerQueue, "unknown">;
  /** Queue consumers may pass a stable batch/message ID when available. */
  sampleKey?: string;
}) {
  const outcome = input.outcome ?? "success";
  const sampleKey =
    input.sampleKey ??
    `${input.queue}:${input.messageCount}:${Math.round(input.ioObservedDurationMs)}`;
  if (
    outcome === "success" &&
    !shouldLogSuccessfulRequest({
      durationMs: input.ioObservedDurationMs,
      requestId: sampleKey,
      samplePercent: 10,
      status: 200,
    })
  ) {
    return;
  }
  logAppEvent(
    outcome === "error" ? "error" : outcome === "success" ? "info" : "warn",
    "worker.queue.finish",
    {
      event: "worker.queue.finish",
      ioObservedDurationMs: input.ioObservedDurationMs,
      messageCount: input.messageCount,
      outcome,
      queue: input.queue,
      source: "worker-entrypoint",
    },
  );
}

export function logWorkerQueueError(input: {
  error: unknown;
  ioObservedDurationMs: number;
  messageCount: number;
  queue: WorkerQueue;
}) {
  logAppEvent(
    "error",
    "worker.queue.error",
    {
      event: "worker.queue.error",
      ioObservedDurationMs: input.ioObservedDurationMs,
      messageCount: input.messageCount,
      outcome: "error",
      queue: input.queue,
      source: "worker-entrypoint",
    },
    input.error,
  );
}

export type WorkerDeadLetterMessage = {
  attempts?: number;
  body: unknown;
  id?: string;
};

function deadLetterMessageType(body: unknown) {
  if (typeof body !== "object" || body === null) return undefined;
  const type = (body as { type?: unknown }).type;
  return typeof type === "string" && type.length <= 128 ? type : undefined;
}

export function logWorkerDeadLetterMessage(input: {
  message: WorkerDeadLetterMessage;
  queue: WorkerQueue;
}) {
  // Like the source queue consumers, never log the message body: it may carry
  // credentials or PII. The platform message id and envelope type identify the
  // dead letter without retaining its payload.
  const messageType = deadLetterMessageType(input.message.body);
  logAppEvent("error", "worker.queue.dead-letter", {
    ...(typeof input.message.attempts === "number"
      ? { attempts: input.message.attempts }
      : {}),
    event: "worker.queue.dead-letter",
    ...(typeof input.message.id === "string"
      ? { messageId: input.message.id }
      : {}),
    ...(messageType === undefined ? {} : { messageType }),
    outcome: "dead-letter",
    queue: input.queue,
    source: "worker-entrypoint",
  });
}

/**
 * Every task the Worker `scheduled` handler dispatches. Crons are shared
 * between tasks, so the cron expression is not an identifier — the task name
 * is what makes a failing scheduled invocation attributable.
 */
export type ScheduledTask =
  | "account-activity-deletion-replay"
  | "auth-and-audit-retention"
  | "auth-record-cleanup"
  | "prometheus-activity-refresh"
  | "upload-pending-cleanup"
  | "weather-refresh-ustc-gaoxin"
  | "weather-refresh-ustc-main"
  | "young-notifications";

/** A getter on a foreign error object must not replace the failure it names. */
function safeScheduledErrorName(error: unknown) {
  try {
    return getSafeErrorName(error);
  } catch {
    return "UnknownError";
  }
}

/** Telemetry must never replace or mask the scheduled failure it describes. */
function recordScheduledTaskAnalytics(input: {
  errorName?: string;
  event: "error" | "finish" | "unknown";
  ioObservedDurationMs: number;
  task: string;
}) {
  try {
    writeScheduledTaskAnalytics(input);
  } catch {
    // Observability must never change scheduled task behaviour.
  }
}

export function logScheduledTaskFinish(
  task: ScheduledTask,
  counts: Record<string, number>,
  ioObservedDurationMs?: number,
) {
  logAppEvent("info", "scheduled.task.finish", {
    ...counts,
    event: "scheduled.task.finish",
    ...(ioObservedDurationMs === undefined ? {} : { ioObservedDurationMs }),
    outcome: "success",
    source: "worker-entrypoint",
    task,
  });
  recordScheduledTaskAnalytics({
    event: "finish",
    ioObservedDurationMs: ioObservedDurationMs ?? 0,
    task,
  });
}

export function logScheduledTaskError(
  task: ScheduledTask | "unknown",
  ioObservedDurationMs: number,
  error: unknown,
) {
  // Task name plus error class only: a scheduled failure must be attributable
  // without a manual traceId join, and without retaining any message, payload,
  // or user identifier.
  const errorName = safeScheduledErrorName(error);
  logAppEvent(
    "error",
    "scheduled.task.error",
    {
      errorName,
      event: "scheduled.task.error",
      ioObservedDurationMs,
      outcome: "error",
      source: "worker-entrypoint",
      task,
    },
    error,
  );
  recordScheduledTaskAnalytics({
    errorName,
    event: "error",
    ioObservedDurationMs,
    task,
  });
}

export function logUnknownScheduledTask(ioObservedDurationMs?: number) {
  logAppEvent("warn", "scheduled.task.unknown", {
    event: "scheduled.task.unknown",
    ...(ioObservedDurationMs === undefined ? {} : { ioObservedDurationMs }),
    outcome: "unknown",
    source: "worker-entrypoint",
  });
  recordScheduledTaskAnalytics({
    event: "unknown",
    ioObservedDurationMs: ioObservedDurationMs ?? 0,
    task: "unknown",
  });
}
