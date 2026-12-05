import { isHttpError, isRedirect, redirect } from "@sveltejs/kit";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";

/**
 * SvelteKit request hooks: locale negotiation, auth routing, CSP nonce,
 * public-SSR headers, and API/page observability for the Cloudflare Worker.
 */
import { getOptionalTrimmedEnv, loadEnv } from "@/app-env";
import {
  resolveDemoBoundary,
  setDemoPrivateHeaders,
} from "@/features/demo/server/demo-request-boundary";
import { LOCALE_COOKIE, negotiateLocale } from "@/i18n/config";
import {
  getCloudflareRequestContext,
  getCloudflareRuntimeTaskScheduler,
  hasCloudflareRuntimeEnv,
  runCloudflareTraceSpan,
  runWithCloudflareRuntimeEnv,
  setCloudflareRequestContext,
} from "@/lib/adapters/cloudflare-runtime";
import { shouldRedirectIncompleteProfileToWelcome } from "@/lib/auth/auth-routing";
import {
  DEMO_COOKIE_NAME,
  hasDemoCookie,
  isDemoRequest,
} from "@/lib/auth/demo-request-signal";
import { hasRequestAuthSignal } from "@/lib/auth/request-auth-signal";
import {
  PUBLIC_SSR_HEADER,
  PUBLIC_SSR_LOCALE_HEADER,
  PUBLIC_SSR_MODE_HEADER,
  PUBLIC_SSR_NONCE_PLACEHOLDER,
} from "@/lib/cloudflare/public-ssr-gateway";
import {
  identifyObservedRequest,
  identifyObservedUser,
  runWithObservability,
} from "@/lib/db/observability-context";
import { setPrivateCacheDefaults } from "@/lib/http-cache-control";
import {
  recordObservedApiError,
  recordObservedApiResponse,
  setApiRequestObservabilityContext,
} from "@/lib/log/api-observability";
import { normalizeApiRoutePath } from "@/lib/log/api-observability-path";
import { logAppEvent } from "@/lib/log/app-logger";
import { elapsedMs, monotonicNowMs } from "@/lib/log/observability-clock";
import { getSafeErrorName } from "@/lib/log/safe-error-name";
import { getTrustedRequestId } from "@/lib/log/worker-entrypoint-observability";
import { observeHttpFeature } from "@/lib/metrics/feature-http-operation";
import {
  type PageAuthMode,
  recordPageRequestError,
  recordPageRequestFinish,
} from "@/lib/metrics/page-observability";
import {
  classifyPageAuthSignalPresence,
  classifyPageSsrClass,
  resolvePageCatalogDetailTab,
} from "@/lib/metrics/page-request-attribution";
import googleAnalyticsHead from "@/lib/metrics/server/google-analytics.html?raw";
import {
  OAUTH_DEVICE_AUTHORIZATION_ENDPOINT_PATH,
  OAUTH_TOKEN_ENDPOINT_PATH,
} from "@/lib/oauth/constants";
import {
  addScriptNonce,
  buildContentSecurityPolicy,
  createScriptNonce,
  formActionSourceFromOAuthRedirectUri,
} from "@/lib/security/csp";
import { setContentSignal } from "@/lib/seo/content-signal";
import {
  isPublicNavigationPath,
  PUBLIC_NAVIGATION_HEADER,
} from "@/lib/shell/public-navigation-contract";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
} as const;
const TRUSTED_FORM_ORIGINS = [
  "http://127.0.0.1:3000",
  "http://localhost:3000",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
  "https://cf.life-ustc.tiankaima.dev",
  "https://life-ustc.tiankaima.dev",
];
const FORM_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const FORM_CONTENT_TYPES = [
  "application/x-www-form-urlencoded",
  "multipart/form-data",
  "text/plain",
];
const OAUTH_FORM_CORS_ENDPOINTS = new Set([
  OAUTH_DEVICE_AUTHORIZATION_ENDPOINT_PATH,
  OAUTH_TOKEN_ENDPOINT_PATH,
]);

function configuredTrustedFormOrigins() {
  const publicOrigin = getOptionalTrimmedEnv("APP_PUBLIC_ORIGIN");
  return new Set(
    [...TRUSTED_FORM_ORIGINS, publicOrigin].filter((origin): origin is string =>
      Boolean(origin),
    ),
  );
}

function isFormContentType(request: Request) {
  const contentType = request.headers.get("content-type");
  return FORM_CONTENT_TYPES.some((type) => contentType?.includes(type));
}

export function crossSiteFormResponse(event: Parameters<Handle>[0]["event"]) {
  if (getOptionalTrimmedEnv("NODE_ENV") === "development") return null;
  if (!FORM_METHODS.has(event.request.method)) return null;
  if (!isFormContentType(event.request)) return null;
  if (OAUTH_FORM_CORS_ENDPOINTS.has(event.url.pathname)) return null;

  const requestOrigin = event.request.headers.get("origin");
  if (!requestOrigin) return null;
  if (requestOrigin === event.url.origin) return null;
  if (configuredTrustedFormOrigins().has(requestOrigin)) return null;

  const message = `Cross-site ${event.request.method} form submissions are forbidden`;
  if (event.request.headers.get("accept")?.includes("application/json")) {
    return Response.json({ message }, { status: 403 });
  }
  return new Response(message, { status: 403 });
}

function isApiRequest(pathname: string) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function observedRoute(pathname: string, routeId: string | null) {
  return isApiRequest(pathname)
    ? normalizeApiRoutePath(pathname)
    : (routeId ?? "unmatched");
}

function isHtmlResponse(response: Response) {
  return response.headers.get("content-type")?.includes("text/html");
}

function responseWithMutableHeaders(response: Response) {
  return new Response(response.body, response);
}

function setSecurityHeaders(headers: Headers) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
}

function responseWithSecurityHeaders(response: Response) {
  const mutableResponse = responseWithMutableHeaders(response);
  setSecurityHeaders(mutableResponse.headers);
  setPrivateCacheDefaults(mutableResponse.headers);
  return mutableResponse;
}

function appendSessionCookies(target: Headers, source?: Headers) {
  for (const cookie of source?.getSetCookie() ?? []) {
    target.append("set-cookie", cookie);
  }
}

function prepareApiObservability(
  request: Request,
  pathname: string,
  requestId: string,
  startMs: number,
) {
  if (!isApiRequest(pathname)) return null;

  setApiRequestObservabilityContext(request, { requestId, startMs });
  return { requestId };
}

function contentLength(response: Response) {
  const value = response.headers.get("content-length");
  if (!value || !/^\d+$/.test(value)) return undefined;
  return Number(value);
}

function oauthAuthorizeFormActionSources(url: URL) {
  if (url.pathname !== "/oauth/authorize") return [];
  const source = formActionSourceFromOAuthRedirectUri(
    url.searchParams.get("redirect_uri"),
  );
  return source ? [source] : [];
}

let hasResolvedPublicPage = false;

const handleWithRuntimeEnv: Handle = async ({ event, resolve }) => {
  const startMs = monotonicNowMs();
  const publicSsrLocale = event.request.headers.get(PUBLIC_SSR_LOCALE_HEADER);
  const publicSsr =
    event.request.headers.get(PUBLIC_SSR_HEADER) === "1" &&
    event.request.headers.get(PUBLIC_SSR_MODE_HEADER) === "page" &&
    (publicSsrLocale === "en-us" || publicSsrLocale === "zh-cn");
  const locale =
    publicSsr && (publicSsrLocale === "en-us" || publicSsrLocale === "zh-cn")
      ? publicSsrLocale
      : negotiateLocale(
          event.cookies.get(LOCALE_COOKIE),
          event.request.headers.get("accept-language"),
        );
  event.locals.locale = locale;
  const requestId =
    getCloudflareRequestContext()?.requestId ??
    getTrustedRequestId(event.request) ??
    crypto.randomUUID();
  identifyObservedRequest(requestId);
  event.locals.requestId = requestId;
  setCloudflareRequestContext({
    method: event.request.method,
    publicResponse: publicSsr || isPublicNavigationPath(event.url.pathname),
    requestId,
    route: observedRoute(event.url.pathname, event.route.id),
  });
  const isMetricsRequest = event.url.pathname === "/metrics";
  const demoRequest = isDemoRequest(event.request);
  const hasAuthSignal =
    !isMetricsRequest && hasRequestAuthSignal(event.request.headers);
  event.locals.publicSsr =
    publicSsr && !hasAuthSignal && !hasDemoCookie(event.request.headers);
  const apiObservability = demoRequest
    ? null
    : prepareApiObservability(
        event.request,
        event.url.pathname,
        requestId,
        startMs,
      );
  let appStartMs: number | undefined;
  let appIoObservedDurationMs = 0;
  let authIoObservedDurationMs = 0;
  let pageAuthMode: PageAuthMode = "anonymous";
  let pageObservationRecorded = false;

  const pageTimings = () => ({
    appIoObservedDurationMs:
      appStartMs === undefined
        ? appIoObservedDurationMs
        : elapsedMs(appStartMs),
    authIoObservedDurationMs,
    totalIoObservedDurationMs: elapsedMs(startMs),
  });
  const pageAttribution = () => ({
    authSignalPresence: classifyPageAuthSignalPresence(hasAuthSignal),
    catalogDetailTab: resolvePageCatalogDetailTab(event.route.id),
    ssrClass: classifyPageSsrClass(event.locals.publicSsr),
  });
  const recordPageFinish = (status: number, responseBytes?: number) => {
    if (
      demoRequest ||
      isMetricsRequest ||
      apiObservability ||
      pageObservationRecorded
    )
      return;
    pageObservationRecorded = true;
    recordPageRequestFinish({
      attribution: pageAttribution(),
      authMode: pageAuthMode,
      locale,
      method: event.request.method,
      requestId,
      responseBytes,
      routeId: event.route.id,
      status,
      timings: pageTimings(),
    });
  };
  const recordPageError = (error: unknown) => {
    if (
      demoRequest ||
      isMetricsRequest ||
      apiObservability ||
      pageObservationRecorded
    )
      return;
    pageObservationRecorded = true;
    recordPageRequestError({
      attribution: pageAttribution(),
      authMode: pageAuthMode,
      errorName: getSafeErrorName(error),
      locale,
      method: event.request.method,
      requestId,
      routeId: event.route.id,
      timings: pageTimings(),
    });
  };

  try {
    loadEnv();
    const nonce = event.locals.publicSsr
      ? PUBLIC_SSR_NONCE_PLACEHOLDER
      : createScriptNonce();
    event.locals.authUser = null;
    event.locals.demo = null;
    if (demoRequest) {
      const boundary = await resolveDemoBoundary(event.request);
      if (boundary.response) {
        const response = responseWithSecurityHeaders(boundary.response);
        // An early hook response never reaches resolve's cookie finalizer.
        if (boundary.clearCookie) {
          response.headers.append(
            "set-cookie",
            event.cookies.serialize(DEMO_COOKIE_NAME, "", {
              path: "/",
              maxAge: 0,
              httpOnly: true,
              sameSite: "lax",
              secure: event.url.protocol === "https:",
            }),
          );
        }
        response.headers.set("x-request-id", requestId);
        return response;
      }
      event.locals.demo = boundary.identity;
    }
    const csrfResponse = crossSiteFormResponse(event);
    if (csrfResponse) {
      const response = responseWithSecurityHeaders(csrfResponse);
      if (apiObservability && !demoRequest) {
        recordObservedApiResponse(event.request, response.status);
      } else {
        recordPageFinish(response.status, contentLength(response));
      }
      response.headers.set("x-request-id", requestId);
      return response;
    }

    const authStartMs = monotonicNowMs();
    const sessionResult =
      hasAuthSignal && !demoRequest
        ? await runCloudflareTraceSpan(
            "app.auth.session",
            { "app.auth.signal_present": true },
            () =>
              import("@/lib/auth/core").then(
                ({ getSessionFromHeadersWithResponseHeaders }) =>
                  getSessionFromHeadersWithResponseHeaders(
                    event.request.headers,
                  ),
              ),
          )
        : null;
    const session = sessionResult?.session ?? null;
    authIoObservedDurationMs = elapsedMs(authStartMs);
    event.locals.authUser = session?.user ?? null;
    if (session?.user?.id) identifyObservedUser(session.user.id, "session");
    pageAuthMode = session?.user.id ? "authenticated" : "anonymous";
    if (
      shouldRedirectIncompleteProfileToWelcome({
        pathname: event.url.pathname,
        url: event.url,
        hasUser: Boolean(session?.user.id),
        hasCompleteProfile: Boolean(
          session?.user.name && session.user.username,
        ),
      })
    ) {
      const returnTo = `${event.url.pathname}${event.url.search}`;
      throw redirect(
        303,
        `/account/welcome?callbackUrl=${encodeURIComponent(returnTo)}`,
      );
    }

    const deferredModules =
      event.route.id === "/catalog/sections/[jwId]/introduction"
        ? ([] as string[])
        : undefined;
    const firstPublicResolve = !hasResolvedPublicPage;
    if (event.locals.publicSsr) hasResolvedPublicPage = true;
    appStartMs = monotonicNowMs();
    const response = await runCloudflareTraceSpan(
      "app.sveltekit.resolve",
      {
        ...(event.locals.publicSsr && {
          "app.ssr.first_public_resolve": firstPublicResolve,
          "app.ssr.hook_before_resolve_ms": Math.max(0, appStartMs - startMs),
        }),
        "http.request.method": event.request.method,
        "http.route": observedRoute(event.url.pathname, event.route.id),
      },
      () =>
        resolve(event, {
          preload: deferredModules
            ? ({ type, path }) => {
                if (type !== "js") return type === "css";
                if (path.includes("/immutable/entry/")) return true;
                deferredModules.push(path);
                return false;
              }
            : undefined,
          transformPageChunk: ({ html }) =>
            addScriptNonce(
              (deferredModules?.length && html.includes("</head>")
                ? html.replace("</head>", () => {
                    const paths = JSON.stringify(deferredModules).replaceAll(
                      "<",
                      "\\u003c",
                    );
                    return `<script>
if (window.PerformanceObserver?.supportedEntryTypes?.includes("largest-contentful-paint")) {
  new PerformanceObserver((entries, observer) => {
    observer.disconnect();
    for (const path of ${paths}) {
      const link = document.createElement("link");
      link.rel = "modulepreload";
      link.href = path;
      document.head.append(link);
    }
  }).observe({type: "largest-contentful-paint", buffered: true});
}
</script></head>`;
                  })
                : html
              )
                .replace(
                  "%life.analytics%",
                  demoRequest ? "" : googleAnalyticsHead,
                )
                .replace('<html lang="zh-CN">', `<html lang="${locale}">`),
              nonce,
            ),
        }),
    );
    appIoObservedDurationMs = elapsedMs(appStartMs);
    appStartMs = undefined;
    const shouldSetCsp = isHtmlResponse(response);

    const mutableResponse = responseWithSecurityHeaders(response);
    if (demoRequest) setDemoPrivateHeaders(mutableResponse.headers);
    appendSessionCookies(mutableResponse.headers, sessionResult?.headers);
    // Unlike browser fetch, the server can see all Set-Cookie headers here,
    // including cookies emitted by SvelteKit resolve and session refresh.
    mutableResponse.headers.delete(PUBLIC_NAVIGATION_HEADER);
    if (
      event.isDataRequest &&
      !demoRequest &&
      event.request.method === "GET" &&
      isPublicNavigationPath(event.url.pathname) &&
      mutableResponse.ok &&
      !mutableResponse.headers.has("set-cookie") &&
      mutableResponse.headers.get("content-type")?.split(";", 1)[0].trim() ===
        "application/json"
    ) {
      mutableResponse.headers.set(PUBLIC_NAVIGATION_HEADER, "1");
    }
    if (apiObservability && !demoRequest) {
      recordObservedApiResponse(event.request, mutableResponse.status);
      mutableResponse.headers.set("x-request-id", apiObservability.requestId);
    } else {
      mutableResponse.headers.set("x-request-id", requestId);
    }
    if (!shouldSetCsp) {
      recordPageFinish(mutableResponse.status, contentLength(mutableResponse));
      return mutableResponse;
    }

    mutableResponse.headers.set("Content-Language", locale);
    setContentSignal(mutableResponse.headers);
    if (event.url.pathname === "/account/sign-in") {
      mutableResponse.headers.set(
        "X-Robots-Tag",
        "noindex, nofollow, noarchive",
      );
    }
    mutableResponse.headers.set(
      "Content-Security-Policy",
      buildContentSecurityPolicy(nonce, {
        formActionSources: oauthAuthorizeFormActionSources(event.url),
        isDevelopment: getOptionalTrimmedEnv("NODE_ENV") === "development",
      }),
    );
    recordPageFinish(mutableResponse.status, contentLength(mutableResponse));
    return mutableResponse;
  } catch (error) {
    if (apiObservability && !demoRequest) {
      if (isRedirect(error)) {
        recordObservedApiResponse(event.request, error.status);
      } else {
        recordObservedApiError(event.request, error);
      }
    } else if (isRedirect(error) || isHttpError(error)) {
      recordPageFinish(error.status);
    } else {
      recordPageError(error);
    }
    throw error;
  }
};

type CloudflareWorkersModule = {
  env?: unknown;
};

let cloudflareWorkersModulePromise:
  | Promise<CloudflareWorkersModule | undefined>
  | undefined;

/**
 * adapter-cloudflare 8 no longer provides `event.platform`: the Workers env is
 * exposed through the `cloudflare:workers` module instead (during `vite dev`
 * it is a virtual module backed by `getPlatformProxy`). The import rejects
 * outside a Workers runtime, such as Vitest, where tests keep injecting a
 * `platform` object on the event.
 */
function loadCloudflareWorkersModule() {
  cloudflareWorkersModulePromise ??= import("cloudflare:workers").then(
    (module) => module as CloudflareWorkersModule,
    () => undefined,
  );
  return cloudflareWorkersModulePromise;
}

export const handle: Handle = async (input) => {
  const platform = input.event.platform as
    | { env?: unknown; context?: unknown; ctx?: unknown }
    | undefined;
  // In the deployed Worker the entry (src/worker.js) has already established
  // the shared runtime context with the per-request env and execution context
  // (waitUntil, ctx.exports, tracing) it was invoked with, which test
  // harnesses may have instrumented; inherit it instead of reading the
  // `cloudflare:workers` module, which only exposes the raw bindings. The
  // module is the env source for `vite dev`, where no Worker entry runs, and
  // unit tests keep injecting `event.platform`.
  const workers = hasCloudflareRuntimeEnv()
    ? undefined
    : await loadCloudflareWorkersModule();
  return await runWithCloudflareRuntimeEnv(
    platform?.env ?? workers?.env,
    () =>
      isDemoRequest(input.event.request)
        ? handleWithRuntimeEnv(input)
        : runWithObservability(
            () =>
              getCloudflareRequestContext() ||
              getTrustedRequestId(input.event.request)
                ? handleWithRuntimeEnv(input)
                : observeHttpFeature(input.event.request, undefined, () =>
                    handleWithRuntimeEnv(input),
                  ),
            getCloudflareRuntimeTaskScheduler(),
          ),
    platform?.ctx ?? platform?.context,
  );
};

export const handleError: HandleServerError = (input) => {
  const { event } = input;
  // SvelteKit 3 routes expected errors (created with `error(...)`) and remote
  // function validation errors through this hook as well. Their bodies are
  // already safe to expose: keep the framework defaults and SvelteKit 2's
  // behavior of not logging them as server errors.
  if (input.kind === "app" || input.kind === "validation") {
    return;
  }
  const status = input.kind === "framework" ? input.error.status : 500;
  if (status === 404 && event.route.id === null) {
    return { message: "Not Found" };
  }

  logAppEvent(
    "error",
    "sveltekit.server-error",
    {
      event: "sveltekit.server-error",
      method: event.request.method,
      requestId: event.locals.requestId,
      route: observedRoute(event.url.pathname, event.route.id),
      source: "sveltekit",
      status,
    },
    input.error,
  );

  return { message: "Internal Error" };
};
