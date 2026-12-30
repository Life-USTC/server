// @ts-nocheck
import { WorkerEntrypoint } from "cloudflare:workers";
import svelteKitWorker from "life-ustc-sveltekit-worker";
import { runWithObservability } from "@/lib/db/observability-context";
import {
  maintainAuditLogRetention,
  maintainOAuthGrantUsageRetention,
  maintainObservabilityRetention,
} from "./features/admin/server/audit-retention";
import { cleanupExpiredAuthRecords } from "./features/auth/server/auth-record-cleanup";
import {
  isCatalogListPath,
  normalizeCatalogListQuery,
  resolveCatalogListPublicSsrMode,
} from "./features/catalog/lib/catalog-list-query";
import { cleanupStaleUploadPendingStorage } from "./features/uploads/server/upload-pending-cleanup";
import { runWeatherCronSnapshot } from "./features/weather/server/weather-cron";
import { maintainYoungObservationRetention } from "./features/young/server/young-observation-retention";
import {
  runWithCloudflareRuntimeEnv,
  setCloudflareRequestContext,
} from "./lib/adapters/cloudflare-runtime";
import { handleAuditLogWriteBatch } from "./lib/audit/audit-log-queue";
import {
  getCacheGenerationSelection,
  invalidateCatalogDataCaches,
  setCacheGeneration,
} from "./lib/cache/cache-generation";
import {
  isCatalogGenerationReplicaName,
  isCatalogGenerationToken,
} from "./lib/cache/catalog-generation-protocol";
import { publicDataDeadline } from "./lib/cache/public-data-freshness";
import { CATALOG_EDGE_CACHE_TAG } from "./lib/catalog-edge-cache-tag";
import { renderPublicNavigation } from "./lib/cloudflare/public-navigation-edge-cache";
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
  PUBLIC_SSR_GENERATION_PARAM,
  PUBLIC_SSR_GENERATION_REPLICA_HEADER,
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
  usesImportedCatalogData,
} from "./lib/cloudflare/public-ssr-gateway";
import { preventSharedStorage } from "./lib/cloudflare/public-ssr-generation";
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
import {
  ANALYTICS_DOCUMENT_PATH,
  analyticsDocument,
} from "./lib/metrics/analytics-document";
import { writeAccountReachCoverage } from "./lib/metrics/analytics-engine";
import { observeHttpFeature } from "./lib/metrics/feature-http-operation";
import { MAP_ACTION_PATH } from "./lib/metrics/map-action";
import { scheduledTasks } from "./lib/metrics/scheduled-tasks";
import { VISIT_PATH } from "./lib/metrics/web-visit";
import { handleWebVisit } from "./lib/metrics/web-visit-handler";
import { buildContentSecurityPolicy } from "./lib/security/csp";
import { CONTENT_SIGNAL } from "./lib/seo/content-signal";

const app = svelteKitWorker;

export { CatalogGenerationObject } from "./lib/cloudflare/catalog-generation-object";

const UPLOAD_PENDING_CLEANUP_CRON = "7 */2 * * *";
const AUTH_RECORD_CLEANUP_CRON = "23 */6 * * *";
const PERSONAL_REMINDER_CRON = "* * * * *";
const TEN_MINUTE_CRON = "*/10 * * * *";
const WEATHER_MAIN_CRON = "*/20 * * * *";
const WEATHER_GAOXIN_CRON = "*/30 * * * *";

function cacheablePublicResponse(response) {
  return (
    ((response.status >= 200 &&
      response.status < 300 &&
      response.headers.get("content-type")?.includes("text/html")) ||
      // SvelteKit omits Content-Type on 304, but revalidation must still use
      // the current data deadline instead of renewing the old HTML lifetime.
      response.status === 304) &&
    !response.headers.has("set-cookie") &&
    response.headers.get(PUBLIC_SSR_DEGRADED_HEADER) !== "1"
  );
}

function prepareCachedRepresentation(response, pathname, renderStartedAt) {
  if (!cacheablePublicResponse(response)) return response;

  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(
    publicSsrCacheHeaders(
      pathname,
      new Date(),
      renderStartedAt,
      publicDataDeadline(),
    ),
  )) {
    headers.set(name, value);
  }
  if (usesImportedCatalogData(pathname))
    headers.set("Cache-Tag", CATALOG_EDGE_CACHE_TAG);
  else headers.delete("Cache-Tag");
  headers.delete("Vary");
  headers.delete("Content-Length");
  headers.delete("x-request-id");
  headers.delete(INTERNAL_REQUEST_ID_HEADER);
  return new Response(response.body, {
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
  const headers = new Headers(response.headers);
  const csp = headers.get("Content-Security-Policy");
  const html = Boolean(headers.get("content-type")?.includes("text/html"));
  const nonce = csp || html ? createNonce() : undefined;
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
  if (!html || !response.body) return rewritten;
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
  url.searchParams.delete(PUBLIC_SSR_GENERATION_PARAM);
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
  url.searchParams.delete(PUBLIC_SSR_GENERATION_PARAM);
  const appRequest = new Request(url, request);
  appRequest.headers.delete(PUBLIC_SSR_GENERATION_REPLICA_HEADER);
  return appRequest;
}

export class PublicSsr extends WorkerEntrypoint {
  async fetch(request) {
    // This entrypoint is a separate invocation: the default entrypoint's
    // runtime context does not reach it, and the SvelteKit adapter drops the
    // execution context passed to `app.fetch` instead of exposing it as
    // `event.platform.ctx`. Establish the context here, exactly as the default
    // entrypoint does, so renders can defer work with `waitUntil` — without it
    // every deferred public cache write is dropped as `scheduler_unavailable`.
    return await runWithCloudflareRuntimeEnv(
      this.env,
      async () => {
        const url = new URL(request.url);
        const pathname = url.pathname;
        const render = async () => {
          const renderStartedAt = new Date();
          const response = await app.fetch(
            svelteKitPublicSsrRequest(request),
            this.env,
            this.ctx,
          );
          return prepareCachedRepresentation(
            response,
            pathname,
            renderStartedAt,
          );
        };
        if (usesImportedCatalogData(pathname)) {
          const generation = url.searchParams.get(PUBLIC_SSR_GENERATION_PARAM);
          if (!isCatalogGenerationToken(generation)) {
            setCacheGeneration(null);
            return preventSharedStorage(await render());
          }
          const replica = request.headers.get(
            PUBLIC_SSR_GENERATION_REPLICA_HEADER,
          );
          setCacheGeneration({
            token: generation,
            replica: isCatalogGenerationReplicaName(replica)
              ? replica
              : undefined,
          });
        }
        return render();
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
  async purgeCatalogRepresentations({
    advanceGeneration = true,
    navigation = false,
  } = {}) {
    if (advanceGeneration) {
      // Description changes call this RPC directly, without the loader's
      // post-commit hook. They must also fence delayed response writes.
      await runWithCloudflareRuntimeEnv(
        this.env,
        invalidateCatalogDataCaches,
        this.ctx,
      );
    }
    // Local workerd does not implement Workers Caching, even when enabled in
    // Wrangler. There is no stored representation to invalidate in that case.
    // A missing cache in production remains a configuration error.
    if (!this.ctx?.cache && this.env?.NODE_ENV === "development") {
      return { ok: true, tags: [] };
    }
    const [ssr, navigationPurge] = await Promise.all([
      purgeEntrypointCatalogCache(this.ctx?.cache),
      navigation
        ? purgeCloudflareZoneCacheByTags(this.env, PUBLIC_SSR_CACHE_PURGE_TAGS)
        : undefined,
    ]);
    return ssr.ok && navigationPurge && !navigationPurge.ok
      ? navigationPurge
      : ssr;
  }
}

async function handleFetch(request, env, context, requestId, edgeObservation) {
  const startMs = monotonicNowMs();
  const finish = (response, requestClass, route, cacheOutcome = "bypass") => {
    edgeObservation.cacheOutcome = cacheOutcome;
    edgeObservation.requestClass = requestClass;
    edgeObservation.route = route;
    edgeObservation.completed = true;
    setCloudflareRequestContext({ method: request.method, requestId, route });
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

  const pathname = new URL(request.url).pathname;
  if (pathname === ANALYTICS_DOCUMENT_PATH) {
    return finish(
      analyticsDocument(request),
      "dynamic",
      ANALYTICS_DOCUMENT_PATH,
    );
  }
  if (pathname === VISIT_PATH || pathname === MAP_ACTION_PATH) {
    const response = await handleWebVisit(request, env.USER_WRITE_RATE_LIMITER);
    return finish(response, "dynamic", pathname);
  }

  // The Workers entrypoint cache can only be purged from inside `PublicSsr`,
  // so the loader's post-import hook lands here and hops over RPC. Handle it
  // before any routing so the internal path never reaches the app or the
  // public SSR cache.
  if (isPublicSsrCachePurgeRequest(request)) {
    const purgeResponse = await handlePublicSsrCachePurgeRequest({
      invalidateData: invalidateCatalogDataCaches,
      // `ctx.exports.X()` requires an Options argument: calling it bare throws
      // `TypeError: parameter 1 is not of type 'Options'` before the RPC is
      // ever dispatched, so the purge never reached `cache.purge()` at all.
      purge: () =>
        context.exports
          .PublicSsr({})
          .purgeCatalogRepresentations({ advanceGeneration: false }),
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
    const route = normalizeWorkerObservedRoute(pathname);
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
  if (navigation) {
    const response = await renderPublicNavigation(
      cachedRequest,
      env.CLOUDFLARE_ZONE_ID && env.CLOUDFLARE_API_TOKEN
        ? env.WORKER_VERSION?.id
        : undefined,
      () => app.fetch(svelteKitPublicSsrRequest(cachedRequest), env, context),
    );
    return finish(
      personalizeCachedResponse(response, requestId),
      "public-ssr-cache",
      edgeObservation.route,
      resolveEdgeCacheOutcome(response),
    );
  }
  const cacheUrl = new URL(cachedRequest.url);
  if (usesImportedCatalogData(cacheUrl.pathname)) {
    const generation = await getCacheGenerationSelection();
    if (!generation) {
      const response = await app.fetch(
        svelteKitPublicSsrRequest(cachedRequest),
        env,
        context,
      );
      return finish(
        personalizeCachedResponse(preventSharedStorage(response), requestId),
        "dynamic",
        edgeObservation.route,
      );
    }
    // A render that finishes after a publish cannot fill the new cache key.
    cacheUrl.searchParams.set(PUBLIC_SSR_GENERATION_PARAM, generation.token);
    if (generation.replica) {
      cachedRequest.headers.set(
        PUBLIC_SSR_GENERATION_REPLICA_HEADER,
        generation.replica,
      );
    }
  }
  edgeObservation.cacheOutcome = "unknown";
  edgeObservation.requestClass = "public-ssr-cache";
  const response = await context.exports
    .PublicSsr({ props: { locale, mode } })
    .fetch(new Request(cacheUrl, cachedRequest), {
      cf: {
        cacheKey: `/_life-ustc-ssr/v3${cacheUrl.pathname}${cacheUrl.search}`,
      },
    });
  return finish(
    personalizeCachedResponse(response, requestId),
    "public-ssr-cache",
    edgeObservation.route,
    resolveEdgeCacheOutcome(response),
  );
}

async function recordWorkerEntrypointError(env, record) {
  try {
    // The invocation context has already unwound. Restore the bindings without
    // reopening the database observation batch or changing the original error.
    await runWithCloudflareRuntimeEnv(env, record);
  } catch {
    // Failure reporting must not replace the invocation error.
  }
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

          return runWithObservability(
            () =>
              observeHttpFeature(request, requestId, () =>
                handleFetch(request, env, context, requestId, edgeObservation),
              ),
            request,
          );
        },
        context,
      );
      return response;
    } catch (error) {
      await recordWorkerEntrypointError(env, () => {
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
          runWithObservability(() => {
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
            if (queue === "dead-letter") {
              // Dead letters are terminal: log each message once and ack so the
              // DLQ consumer can never retry-loop.
              for (const message of batch.messages) {
                logWorkerDeadLetterMessage(message);
                message.ack();
              }
              return { outcome: "success" };
            }
            throw new Error("Unsupported queue");
          }, "queue.unhandled"),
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
    // Each task owns its observation batch and database cleanup, including
    // tasks that share one scheduled invocation.
    async function run(task, execute) {
      const startMs = monotonicNowMs();
      try {
        await runWithCloudflareRuntimeEnv(
          env,
          () =>
            runWithObservability(async () => {
              const report = await execute();
              if (report)
                logScheduledTaskFinish(task, report, elapsedMs(startMs));
            }, "scheduled.unhandled"),
          context,
        );
      } catch (error) {
        await recordWorkerEntrypointError(env, () =>
          logScheduledTaskError(task, elapsedMs(startMs), error),
        );
        throw error;
      }
    }

    switch (controller.cron) {
      case PERSONAL_REMINDER_CRON: {
        const results = await Promise.allSettled([
          run(scheduledTasks.personalReminders, async () => {
            const { runWorkspaceNotificationCron } = await import(
              "./features/workspace/server/workspace-notification-cron"
            );
            return runWorkspaceNotificationCron(
              maintenancePrisma,
              new Date(),
              true,
            );
          }),
          run(scheduledTasks.weatherReminders, async () => {
            const { runWeatherReminderCron } = await import(
              "./features/workspace/server/weather-reminder-cron"
            );
            return runWeatherReminderCron(maintenancePrisma);
          }),
        ]);
        for (const result of results) {
          if (result.status === "rejected") throw result.reason;
        }
        return;
      }
      case TEN_MINUTE_CRON: {
        // Drain independent tasks before propagating any failure to Cloudflare.
        const results = await Promise.allSettled([
          run(scheduledTasks.agentSearchEmbeddings, async () => {
            const { indexAgentSearch } = await import(
              "./features/agent/server/search-index"
            );
            return indexAgentSearch(prisma);
          }),
          run(scheduledTasks.publicationEmbeddings, async () => {
            const { indexPublicationEmbeddings } = await import(
              "./features/publications/server/publication-embeddings"
            );
            return indexPublicationEmbeddings(prisma);
          }),
          run(scheduledTasks.eventDestinations, async () => {
            const { indexEventDestinations } = await import(
              "./features/campus-map/server/event-index"
            );
            return indexEventDestinations(prisma);
          }),
          run(scheduledTasks.publicationAgent, async () => {
            const key = env.DEEPSEEK_API_KEY?.trim();
            if (!key) return;
            const { runPublicationJobs } = await import(
              "./features/agent/server/jobs"
            );
            const { campusData } = await import("./features/agent/server/data");
            return runPublicationJobs(prisma, campusData, key);
          }),
          run(scheduledTasks.publicationAnalysis, async () => {
            const { backfillPublicationAnalysis } = await import(
              "./features/publications/server/publication-backfill"
            );
            return backfillPublicationAnalysis(prisma);
          }),
          run(scheduledTasks.favoriteSnapshot, async () => {
            // Coverage is independent of both traffic and snapshot availability.
            writeAccountReachCoverage();
            const { refreshFavoriteSnapshot } = await import(
              "./lib/metrics/favorite-snapshot"
            );
            return refreshFavoriteSnapshot();
          }),
          run(scheduledTasks.workspaceNotifications, async () => {
            const { runWorkspaceNotificationCron } = await import(
              "./features/workspace/server/workspace-notification-cron"
            );
            return runWorkspaceNotificationCron(maintenancePrisma);
          }),
        ]);
        for (const result of results) {
          if (result.status === "rejected") throw result.reason;
        }
        return;
      }
      case UPLOAD_PENDING_CLEANUP_CRON:
        return run(scheduledTasks.uploadPendingCleanup, () =>
          cleanupStaleUploadPendingStorage(prisma),
        );
      case AUTH_RECORD_CLEANUP_CRON:
        return run(scheduledTasks.authAndAuditRetention, async () => {
          const [authRecords, auditLog, oauthUsage, observability] =
            await Promise.all([
              cleanupExpiredAuthRecords(maintenancePrisma),
              maintainAuditLogRetention(maintenancePrisma),
              maintainOAuthGrantUsageRetention(maintenancePrisma),
              // Frozen history keeps its original retention after cutover.
              Date.now() <
              Date.parse(env.LEGACY_OBSERVABILITY_RETENTION_UNTIL ?? "")
                ? maintainObservabilityRetention(maintenancePrisma)
                : undefined,
            ]);
          if (!auditLog.auditRetentionComplete) {
            throw new Error(
              "Audit retention did not finish within its batch limit",
            );
          }
          // The maintenance role can delete expired conversations and can
          // only select the expiry column. It cannot read questions or replies.
          await maintenancePrisma.$executeRaw`
            DELETE FROM "UserAssistant" WHERE "expiresAt"<=(statement_timestamp() AT TIME ZONE 'UTC')
          `;
          const youngObservations =
            await maintainYoungObservationRetention(maintenancePrisma);
          return {
            ...authRecords,
            ...auditLog,
            ...oauthUsage,
            ...observability,
            ...youngObservations,
          };
        });
      case WEATHER_MAIN_CRON:
        return run(scheduledTasks.weatherMain, () =>
          runWeatherCronSnapshot("ustc-main"),
        );
      case WEATHER_GAOXIN_CRON:
        return run(scheduledTasks.weatherGaoxin, () =>
          runWeatherCronSnapshot("ustc-gaoxin"),
        );
      default:
        return run("unknown", () => logUnknownScheduledTask());
    }
  },
};
