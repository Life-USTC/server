import { WorkerEntrypoint } from "cloudflare:workers";
import svelteKitWorker from "life-ustc-sveltekit-worker";
import {
  identifyObservedRequest,
  runWithObservability,
} from "@/lib/db/observability-context";
import {
  maintainAuditLogRetention,
  maintainOAuthGrantUsageRetention,
  maintainObservabilityRetention,
} from "./features/admin/server/audit-retention";
import { refreshPrometheusActivity } from "./features/admin/server/prometheus-metrics-data";
import { cleanupExpiredAuthRecords } from "./features/auth/server/auth-record-cleanup";
import {
  isCatalogListPath,
  normalizeCatalogListQuery,
  resolveCatalogListPublicSsrMode,
} from "./features/catalog/lib/catalog-list-query";
import { setDemoPrivateHeaders } from "./features/demo/server/demo-request-boundary";
import { cleanupStaleUploadPendingStorage } from "./features/uploads/server/upload-pending-cleanup";
import { runWeatherCronSnapshot } from "./features/weather/server/weather-cron";
import {
  getCloudflareRuntimeTaskScheduler,
  runWithCloudflareRuntimeEnv,
  setCloudflareRequestContext,
} from "./lib/adapters/cloudflare-runtime";
import { handleAuditLogWriteBatch } from "./lib/audit/audit-log-queue";
import { isDemoRequest } from "./lib/auth/demo-request-signal";
import { CATALOG_EDGE_CACHE_TAG } from "./lib/catalog-edge-cache-tag";
import {
  handlePublicSsrCachePurgeRequest,
  isPublicSsrCachePurgeRequest,
  PUBLIC_SSR_CACHE_PURGE_PATH,
  PUBLIC_SSR_CACHE_PURGE_TAGS,
  purgeCloudflareZoneCacheByTags,
  purgeEntrypointCatalogCache,
  resolvePublicSsrCachePurgeSecret,
} from "./lib/cloudflare/public-ssr-cache-purge";
import {
  buildPublicNotFoundHtml,
  isCacheablePublicNavigation,
  isLegacyCalendarSubscriptionFeedRequest,
  PUBLIC_SSR_DEGRADED_HEADER,
  PUBLIC_SSR_HEADER,
  PUBLIC_SSR_LOCALE_CACHE_PARAM,
  PUBLIC_SSR_LOCALE_HEADER,
  PUBLIC_SSR_MODE_CACHE_PARAM,
  PUBLIC_SSR_MODE_HEADER,
  PUBLIC_SSR_NONCE_PLACEHOLDER,
  publicSsrCacheHeaders,
  removePublicSsrHeaders,
  resolveCourseDetailTabQueryRedirect,
  resolveLegacyCalendarFeedRedirect,
  resolveLegacyCatalogRedirect,
  resolveLegacySignInRedirect,
  resolvePublicSsrLocale,
  resolvePublicSsrMode,
  resolveSectionDetailTabQueryRedirect,
  resolveTeacherDetailTabQueryRedirect,
  shouldRoutePublicSsrCache,
} from "./lib/cloudflare/public-ssr-gateway";
import { maintenancePrisma } from "./lib/db/maintenance-prisma";
import { prisma } from "./lib/db/prisma";
import { setPrivateCacheDefaults } from "./lib/http-cache-control";
import { elapsedMs, monotonicNowMs } from "./lib/log/observability-clock";
import {
  INTERNAL_REQUEST_ID_HEADER,
  logScheduledTaskError,
  logScheduledTaskFinish,
  logUnknownScheduledTask,
  logWorkerDeadLetterMessage,
  logWorkerFetchError,
  logWorkerQueueError,
  logWorkerQueueFinish,
  normalizePublicSsrObservedRoute,
  normalizeWorkerObservedRoute,
  observedEdgeResponse,
  resolveEdgeCacheOutcome,
  resolveWorkerQueue,
  setTrustedRequestIdHeader,
} from "./lib/log/worker-entrypoint-observability";
import { observeHttpFeature } from "./lib/metrics/feature-http-operation";
import { buildContentSecurityPolicy } from "./lib/security/csp";
import { CONTENT_SIGNAL } from "./lib/seo/content-signal";
import {
  isSuccessfulPublicNavigationData,
  PUBLIC_NAVIGATION_HEADER,
} from "./lib/shell/public-navigation-contract";

const app = svelteKitWorker;
const UPLOAD_PENDING_CLEANUP_CRON = "7 */2 * * *";
const AUTH_RECORD_CLEANUP_CRON = "23 */6 * * *";
const YOUNG_NOTIFICATION_CRON = "*/10 * * * *";
const PROMETHEUS_ACTIVITY_CRON = "* * * * *";
const WEATHER_MAIN_CRON = "*/20 * * * *";
const WEATHER_GAOXIN_CRON = "*/30 * * * *";

function cacheablePublicResponse(response) {
  return (
    response.status >= 200 &&
    response.status < 300 &&
    response.headers.get("content-type")?.includes("text/html") &&
    !response.headers.has("set-cookie") &&
    response.headers.get(PUBLIC_SSR_DEGRADED_HEADER) !== "1"
  );
}

async function prepareCachedRepresentation(
  response,
  pathname,
  renderStartedAt,
) {
  const navigation = pathname.endsWith("/__data.json");
  let body = response.body;
  if (navigation) {
    response = new Response(body, response);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Cloudflare-CDN-Cache-Control", "no-store");
    if (
      response.status !== 200 ||
      response.headers.has("set-cookie") ||
      response.headers.get(PUBLIC_SSR_DEGRADED_HEADER) === "1" ||
      response.headers.get(PUBLIC_NAVIGATION_HEADER) !== "1" ||
      response.headers.get("content-type")?.split(";", 1)[0].trim() !==
        "application/json"
    )
      return response;
    const text = await response.text();
    response = new Response(text, response);
    try {
      if (!isSuccessfulPublicNavigationData(JSON.parse(text))) return response;
    } catch {
      return response;
    }
    body = response.body;
    pathname = pathname.slice(0, -"/__data.json".length);
  } else if (!cacheablePublicResponse(response)) return response;

  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(
    publicSsrCacheHeaders(pathname, new Date(), renderStartedAt),
  )) {
    headers.set(name, value);
  }
  if (navigation) {
    // Navigation also covers short-lived facts such as publication/profile data.
    const cacheControl = headers
      .get("Cloudflare-CDN-Cache-Control")
      .replace(
        /max-age=(\d+)/,
        (_match, seconds) => `max-age=${Math.min(60, Number(seconds))}`,
      )
      .replace(/stale-while-revalidate=\d+/, "stale-while-revalidate=0");
    headers.set("Cache-Control", cacheControl);
    headers.set("Cloudflare-CDN-Cache-Control", cacheControl);
  }
  if (pathname === "/" || pathname.startsWith("/catalog/")) {
    headers.set("Cache-Tag", CATALOG_EDGE_CACHE_TAG);
  } else {
    headers.delete("Cache-Tag");
  }
  headers.delete("Vary");
  headers.delete("Content-Length");
  headers.delete("x-request-id");
  headers.delete(INTERNAL_REQUEST_ID_HEADER);
  return new Response(body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

function publicNotFoundResponse(locale, headRequest) {
  const body = buildPublicNotFoundHtml(locale);
  return new Response(headRequest ? null : body, {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
      "Cloudflare-CDN-Cache-Control": "no-store",
      "Content-Language": locale,
      "Content-Security-Policy": buildContentSecurityPolicy(createNonce()),
      "Content-Signal": CONTENT_SIGNAL,
      "Content-Type": "text/html; charset=utf-8",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      Vary: "Accept-Language, Cookie",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}

class ScriptNonceRewriter {
  constructor(nonce) {
    this.nonce = nonce;
  }

  element(element) {
    element.setAttribute("nonce", this.nonce);
  }
}

function personalizeCachedResponse(response, requestId) {
  const nonce = createNonce();
  const headers = new Headers(response.headers);
  const csp = headers.get("Content-Security-Policy");
  if (csp) {
    headers.set(
      "Content-Security-Policy",
      csp.replaceAll(PUBLIC_SSR_NONCE_PLACEHOLDER, nonce),
    );
  }
  headers.delete("Content-Length");
  headers.delete("ETag");
  headers.delete("Server-Timing");
  headers.delete(INTERNAL_REQUEST_ID_HEADER);
  headers.set("x-request-id", requestId);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Cloudflare-CDN-Cache-Control", "no-store");
  headers.set("Vary", "Accept-Language, Cookie");

  const rewritten = new Response(response.body, {
    headers,
    status: response.status,
  });
  if (!headers.get("content-type")?.includes("text/html") || !response.body) {
    return rewritten;
  }
  return new HTMLRewriter()
    .on("script[nonce]", new ScriptNonceRewriter(nonce))
    .transform(rewritten);
}

function directRequest(request, requestId) {
  // The generated SvelteKit worker owns a separate runtime context. Forward the
  // edge-generated ID explicitly even when the incoming headers need no cleanup.
  const headers = new Headers(request.headers);
  removePublicSsrHeaders(headers);
  setTrustedRequestIdHeader(headers, requestId);
  if (!request.body) {
    return new Request(request, { headers });
  }

  // Supplying the original body explicitly avoids teeing it and preserves the
  // runtime's known-length stream, which R2 requires for streamed uploads.
  // Leave unread bodies to the runtime after an early response. Cancelling one
  // here can break the next request on the same connection.
  return new Request(request, {
    body: request.body,
    duplex: "half",
    headers,
  });
}

function publicSsrRequest(request, mode, locale, requestId) {
  const url = new URL(request.url);
  const navigation = url.pathname.endsWith("/__data.json");
  const pagePath = navigation
    ? url.pathname.slice(0, -"/__data.json".length)
    : url.pathname;
  const catalogListPath = isCatalogListPath(pagePath);
  const canonicalQuery = catalogListPath
    ? normalizeCatalogListQuery(pagePath, url.searchParams)
    : new URLSearchParams();
  if (navigation && catalogListPath) {
    for (const [key, value] of url.searchParams) {
      if (key.startsWith("x-sveltekit-")) canonicalQuery.append(key, value);
    }
    canonicalQuery.sort();
  }
  if (mode === "page" && !catalogListPath) {
    for (const key of Array.from(new Set(url.searchParams.keys())).sort()) {
      for (const value of url.searchParams.getAll(key)) {
        canonicalQuery.append(key, value);
      }
    }
  }
  url.search = canonicalQuery.toString();
  url.searchParams.set(PUBLIC_SSR_LOCALE_CACHE_PARAM, locale);
  url.searchParams.set(PUBLIC_SSR_MODE_CACHE_PARAM, mode);
  const headers = new Headers(request.headers);
  headers.delete("authorization");
  headers.delete("cookie");
  headers.delete("accept-encoding");
  removePublicSsrHeaders(headers);
  headers.set(PUBLIC_SSR_HEADER, "1");
  headers.set(PUBLIC_SSR_LOCALE_HEADER, locale);
  headers.set(PUBLIC_SSR_MODE_HEADER, mode);
  setTrustedRequestIdHeader(headers, requestId);
  return new Request(url, {
    headers,
    method: request.method,
    redirect: "manual",
  });
}

function svelteKitPublicSsrRequest(request) {
  const url = new URL(request.url);
  url.searchParams.delete(PUBLIC_SSR_LOCALE_CACHE_PARAM);
  url.searchParams.delete(PUBLIC_SSR_MODE_CACHE_PARAM);
  return new Request(url, request);
}

export class PublicSsr extends WorkerEntrypoint {
  async fetch(request) {
    const renderStartedAt = new Date();
    // This entrypoint is a separate invocation: the default entrypoint's
    // runtime context does not reach it, and the SvelteKit adapter drops the
    // execution context passed to `app.fetch` instead of exposing it as
    // `event.platform.ctx`. Establish the context here, exactly as the default
    // entrypoint does, so renders can defer work with `waitUntil` — without it
    // every deferred public cache write is dropped as `scheduler_unavailable`.
    return await runWithCloudflareRuntimeEnv(
      this.env,
      async () => {
        const response = await app.fetch(
          svelteKitPublicSsrRequest(request),
          this.env,
          this.ctx,
        );
        return prepareCachedRepresentation(
          response,
          new URL(request.url).pathname,
          renderStartedAt,
        );
      },
      this.ctx,
    );
  }

  /**
   * Invalidate the cached public SSR representations.
   *
   * `cache.purge()` only affects the entrypoint that calls it, so this cannot
   * live on the default entrypoint or in the Node static loader — both would
   * purge a cache that never stored this HTML. The default entrypoint reaches
   * it over RPC from the authenticated internal purge route.
   */
  async purgeCatalogRepresentations() {
    // Local workerd does not implement Workers Caching, even when enabled in
    // Wrangler. There is no stored representation to invalidate in that case.
    // A missing cache in production remains a configuration error.
    if (
      !this.ctx?.cache &&
      (this.env?.NODE_ENV === "development" || this.env?.NODE_ENV === "test")
    ) {
      return { ok: true, tags: [] };
    }
    return purgeEntrypointCatalogCache(this.ctx?.cache);
  }
}

async function handleFetch(request, env, context, requestId, edgeObservation) {
  const startMs = monotonicNowMs();
  const finish = (response, requestClass, route, cacheOutcome = "bypass") => {
    edgeObservation.cacheOutcome = cacheOutcome;
    edgeObservation.requestClass = requestClass;
    edgeObservation.route = route;
    edgeObservation.completed = true;
    return observedEdgeResponse({
      cacheOutcome,
      request,
      requestClass,
      requestId,
      response,
      route,
      startMs,
    });
  };

  // The Workers entrypoint cache can only be purged from inside `PublicSsr`,
  // so the loader's post-import hook lands here and hops over RPC. Handle it
  // before any routing so the internal path never reaches the app or the
  // public SSR cache.
  if (isPublicSsrCachePurgeRequest(request)) {
    const purgeResponse = await handlePublicSsrCachePurgeRequest({
      // `ctx.exports.X()` requires an Options argument: calling it bare throws
      // `TypeError: parameter 1 is not of type 'Options'` before the RPC is
      // ever dispatched, so the purge never reached `cache.purge()` at all.
      purge: () => context.exports.PublicSsr({}).purgeCatalogRepresentations(),
      request,
      secret: resolvePublicSsrCachePurgeSecret(env),
      zonePurge: () =>
        purgeCloudflareZoneCacheByTags(env, PUBLIC_SSR_CACHE_PURGE_TAGS),
    });
    return finish(purgeResponse, "dynamic", PUBLIC_SSR_CACHE_PURGE_PATH);
  }

  const legacyRedirect = resolveLegacyCatalogRedirect(request);
  if (legacyRedirect) {
    return finish(
      new Response(null, {
        status: 301,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: legacyRedirect,
        },
      }),
      "catalog-redirect",
      "/:legacy-catalog-route",
    );
  }
  const legacySignInRedirect = resolveLegacySignInRedirect(request);
  if (legacySignInRedirect) {
    return finish(
      new Response(null, {
        status: 308,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: legacySignInRedirect,
        },
      }),
      "legacy-redirect",
      "/signin",
    );
  }
  const legacyCalendarFeedRedirect = resolveLegacyCalendarFeedRedirect(request);
  if (legacyCalendarFeedRedirect) {
    return finish(
      new Response(null, {
        status: 308,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: legacyCalendarFeedRedirect,
        },
      }),
      "legacy-redirect",
      "/api/users/:credential/calendar.ics",
    );
  }
  if (isLegacyCalendarSubscriptionFeedRequest(request)) {
    return finish(
      new Response(
        JSON.stringify({
          error:
            "This calendar feed URL was retired. Copy a new feed URL from workspace subscriptions.",
        }),
        {
          status: 410,
          headers: {
            "Cache-Control": "public, max-age=86400",
            "Content-Type": "application/json; charset=utf-8",
          },
        },
      ),
      "legacy-redirect",
      "/api/calendar-subscriptions/:id/calendar.ics",
    );
  }
  const sectionTabQueryRedirect = resolveSectionDetailTabQueryRedirect(request);
  if (sectionTabQueryRedirect) {
    return finish(
      new Response(null, {
        status: 308,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: sectionTabQueryRedirect,
        },
      }),
      "catalog-redirect",
      "/catalog/sections/:id",
    );
  }
  const courseTabQueryRedirect = resolveCourseDetailTabQueryRedirect(request);
  if (courseTabQueryRedirect) {
    return finish(
      new Response(null, {
        status: 308,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: courseTabQueryRedirect,
        },
      }),
      "catalog-redirect",
      "/catalog/courses/:id",
    );
  }
  const teacherTabQueryRedirect = resolveTeacherDetailTabQueryRedirect(request);
  if (teacherTabQueryRedirect) {
    return finish(
      new Response(null, {
        status: 308,
        headers: {
          "Cache-Control": "public, max-age=86400",
          Location: teacherTabQueryRedirect,
        },
      }),
      "catalog-redirect",
      "/catalog/teachers/:id",
    );
  }
  const navigation = isCacheablePublicNavigation(request);
  const mode = navigation
    ? "page"
    : resolvePublicSsrMode(request, resolveCatalogListPublicSsrMode);
  if (!navigation && !shouldRoutePublicSsrCache(request, mode)) {
    const route = normalizeWorkerObservedRoute(new URL(request.url).pathname);
    edgeObservation.cacheOutcome = "dynamic";
    edgeObservation.requestClass = "dynamic";
    edgeObservation.route = route;
    let response = await app.fetch(
      directRequest(request, requestId),
      env,
      context,
    );
    // SvelteKit can create early redirect/error responses after the request hook
    // exits. Apply the private default at the outer boundary as well.
    response = new Response(response.body, response);
    setPrivateCacheDefaults(response.headers);
    return finish(response, "dynamic", route, "dynamic");
  }

  const locale = resolvePublicSsrLocale(request);
  if (mode === "not-found") {
    return finish(
      publicNotFoundResponse(locale, request.method === "HEAD"),
      "public-not-found",
      "public-not-found",
    );
  }
  const cachedRequest = publicSsrRequest(request, mode, locale, requestId);
  const cacheUrl = new URL(cachedRequest.url);
  edgeObservation.cacheOutcome = "unknown";
  edgeObservation.requestClass = "public-ssr-cache";
  const response = await context.exports
    .PublicSsr({ props: { locale, mode } })
    .fetch(cachedRequest, {
      cf: { cacheKey: cacheUrl.pathname + cacheUrl.search },
    });
  return finish(
    personalizeCachedResponse(response, requestId),
    "public-ssr-cache",
    edgeObservation.route,
    resolveEdgeCacheOutcome(response),
  );
}

export default {
  async fetch(request, env, context) {
    const requestId = crypto.randomUUID();
    const startMs = monotonicNowMs();
    const edgeObservation = {
      cacheOutcome: "dynamic",
      completed: false,
      requestClass: "dynamic",
      route: normalizePublicSsrObservedRoute(new URL(request.url).pathname),
    };
    try {
      const response = await runWithCloudflareRuntimeEnv(
        env,
        () => {
          setCloudflareRequestContext({
            method: request.method,
            requestId,
            route: edgeObservation.route,
          });
          if (isDemoRequest(request)) {
            edgeObservation.completed = true;
            // Route demo requests before cache purge, redirects, shared cache,
            // and persistent request observations. The hook owns admission.
            return app
              .fetch(directRequest(request, requestId), env, context)
              .then((response) => {
                const privateResponse = new Response(response.body, response);
                setDemoPrivateHeaders(privateResponse.headers);
                privateResponse.headers.set("x-request-id", requestId);
                return privateResponse;
              });
          }
          return runWithObservability(() => {
            identifyObservedRequest(requestId);
            return observeHttpFeature(request, requestId, () =>
              handleFetch(request, env, context, requestId, edgeObservation),
            );
          }, getCloudflareRuntimeTaskScheduler());
        },
        context,
      );
      return response;
    } catch (error) {
      if (!edgeObservation.completed) {
        edgeObservation.completed = true;
        observedEdgeResponse({
          cacheOutcome: edgeObservation.cacheOutcome,
          request,
          requestClass: edgeObservation.requestClass,
          requestId,
          response: new Response(null, { status: 500 }),
          route: edgeObservation.route,
          startMs,
        });
      }
      logWorkerFetchError({
        error,
        ioObservedDurationMs: elapsedMs(startMs),
        requestId,
      });
      throw error;
    }
  },
  async queue(batch, env, context) {
    const startMs = monotonicNowMs();
    const queue = resolveWorkerQueue(batch.queue);
    try {
      const queueResult = await runWithCloudflareRuntimeEnv(
        env,
        () =>
          runWithObservability(
            () => {
              if (queue === "audit") {
                return handleAuditLogWriteBatch(batch);
              }
              if (queue === "calendar") {
                return import(
                  "./features/calendar/server/calendar-export-rebuild"
                ).then(({ handleCalendarExportRebuildBatch }) =>
                  handleCalendarExportRebuildBatch(batch),
                );
              }
              if (
                queue === "audit-dead-letter" ||
                queue === "calendar-dead-letter"
              ) {
                // Dead letters are terminal: log each message once and ack so the
                // DLQ consumer can never retry-loop.
                for (const message of batch.messages) {
                  logWorkerDeadLetterMessage({ message, queue });
                  message.ack();
                }
                return { outcome: "success" };
              }
              throw new Error("Unsupported queue");
            },
            getCloudflareRuntimeTaskScheduler(),
            "queue.unhandled",
          ),
        context,
      );
      logWorkerQueueFinish({
        ioObservedDurationMs: elapsedMs(startMs),
        messageCount: batch.messages.length,
        outcome: queueResult?.outcome,
        queue,
      });
    } catch (error) {
      logWorkerQueueError({
        error,
        ioObservedDurationMs: elapsedMs(startMs),
        messageCount: batch.messages.length,
        queue,
      });
      throw error;
    }
  },
  async scheduled(controller, env, context) {
    const startMs = monotonicNowMs();
    let task = "unknown";
    try {
      await runWithCloudflareRuntimeEnv(
        env,
        () =>
          runWithObservability(
            async () => {
              if (controller.cron === UPLOAD_PENDING_CLEANUP_CRON) {
                task = "upload-pending-cleanup";
                const report = await cleanupStaleUploadPendingStorage(prisma);
                logScheduledTaskFinish(task, report, elapsedMs(startMs));
                return;
              }

              if (controller.cron === AUTH_RECORD_CLEANUP_CRON) {
                task = "auth-and-audit-retention";
                const [authRecords, auditLog, oauthUsage, observability] =
                  await Promise.all([
                    cleanupExpiredAuthRecords(maintenancePrisma),
                    maintainAuditLogRetention(maintenancePrisma),
                    maintainOAuthGrantUsageRetention(maintenancePrisma),
                    maintainObservabilityRetention(maintenancePrisma),
                  ]);
                if (!auditLog.auditRetentionComplete) {
                  throw new Error(
                    "Audit retention did not finish within its batch limit",
                  );
                }
                logScheduledTaskFinish(
                  task,
                  {
                    ...authRecords,
                    ...auditLog,
                    ...oauthUsage,
                    ...observability,
                  },
                  elapsedMs(startMs),
                );
                return;
              }

              if (controller.cron === YOUNG_NOTIFICATION_CRON) {
                task = "young-notifications";
                const { runYoungNotificationCron } = await import(
                  "./features/young/server/young-notification-cron"
                );
                const report =
                  await runYoungNotificationCron(maintenancePrisma);
                logScheduledTaskFinish(task, report, elapsedMs(startMs));
                return;
              }

              if (controller.cron === PROMETHEUS_ACTIVITY_CRON) {
                task = "prometheus-activity-refresh";
                const { refreshed } = await refreshPrometheusActivity();
                logScheduledTaskFinish(
                  task,
                  { refreshed: Number(refreshed) },
                  elapsedMs(startMs),
                );
                return;
              }

              if (controller.cron === WEATHER_MAIN_CRON) {
                task = "weather-refresh-ustc-main";
                const report = await runWeatherCronSnapshot("ustc-main");
                logScheduledTaskFinish(task, report, elapsedMs(startMs));
                return;
              }

              if (controller.cron === WEATHER_GAOXIN_CRON) {
                task = "weather-refresh-ustc-gaoxin";
                const report = await runWeatherCronSnapshot("ustc-gaoxin");
                logScheduledTaskFinish(task, report, elapsedMs(startMs));
                return;
              }

              logUnknownScheduledTask(elapsedMs(startMs));
            },
            getCloudflareRuntimeTaskScheduler(),
            "scheduled.unhandled",
          ),
        context,
      );
    } catch (error) {
      logScheduledTaskError(task, elapsedMs(startMs), error);
      throw error;
    }
  },
};
