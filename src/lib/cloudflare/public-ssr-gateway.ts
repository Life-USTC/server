import { academicEntityPath } from "@/features/catalog/lib/academic-detail-path";
/**
 * Decides which paths may use anonymous HTML SSR caching and which must stay
 * dynamic (account, admin, OAuth, or request-time bus data). Public content
 * uses the same anonymous representation for signed-in visitors.
 * See docs/policies/rendering-and-cache.yaml for the product rules.
 */
import { resolveCatalogDetailTabQueryRedirect } from "@/features/catalog/lib/catalog-detail-tab";
import { resolveSectionDetailTabQueryRedirect } from "@/features/section-detail/lib/section-detail-tab";
import { hasRequestAuthSignal } from "@/lib/auth/request-auth-signal";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { hasPersonalList } from "@/lib/navigation/directory";
import { INTERNAL_ROUTE_PREFIX } from "@/lib/navigation/internal-routes";
import {
  isPublicNavigationPath,
  PUBLIC_NAVIGATION_REFRESH_HEADER,
} from "@/lib/shell/public-navigation-contract";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

export { resolveSectionDetailTabQueryRedirect };

export const PUBLIC_SSR_DEGRADED_HEADER = "x-life-public-ssr-degraded";
export const PUBLIC_SSR_HEADER = "x-life-public-ssr";
export const PUBLIC_SSR_LOCALE_HEADER = "x-life-public-ssr-locale";
export const PUBLIC_SSR_MODE_HEADER = "x-life-public-ssr-mode";
export const PUBLIC_SSR_GENERATION_HEADER = "x-life-public-cache-generation";
export const PUBLIC_SSR_GENERATION_REPLICA_HEADER =
  "x-life-public-cache-replica";
export const PUBLIC_SSR_GENERATION_PARAM = "__life_cache_generation";
export const PUBLIC_SSR_NONCE_PLACEHOLDER = "life-ustc-public-ssr-nonce";
export const PUBLIC_SSR_LOCALE_CACHE_PARAM = "__life_locale";
export const PUBLIC_SSR_MODE_CACHE_PARAM = "__life_mode";
/** Shared-cache lifetime of a stored public SSR representation, in seconds. */
export const PUBLIC_SSR_SHARED_CACHE_MAX_AGE_SECONDS = 86_400;

/**
 * Cache-Control stored with the shared public SSR representation.
 *
 * `max-age=0` is deliberate: `personalizeCachedResponse` re-stamps a fresh
 * nonce and request id on every hit, so a browser must never reuse a stored
 * copy on its own. `s-maxage` applies to shared caches only, so it gives the
 * Workers entrypoint cache a real lifetime without relaxing the browser rule.
 * Without it the representation is not storable at all and every request is
 * reported as `Cf-Cache-Status: DYNAMIC`.
 *
 * The lifetime is only safe because a committed catalog import purges this
 * cache through the `PublicSsr` entrypoint — see
 * `src/lib/cloudflare/public-ssr-cache-purge.ts`.
 */
export const PUBLIC_SSR_BROWSER_CACHE_CONTROL = `public, max-age=0, s-maxage=${PUBLIC_SSR_SHARED_CACHE_MAX_AGE_SECONDS}, stale-while-revalidate=300, stale-if-error=0`;
export const PUBLIC_SSR_PAGE_EDGE_CACHE_CONTROL = `public, max-age=${PUBLIC_SSR_SHARED_CACHE_MAX_AGE_SECONDS}, stale-while-revalidate=300, stale-if-error=0`;

export type PublicSsrMode = "page" | "not-found";
export type PublicSsrLocale = "en-us" | "zh-cn";
export type PublicSsrRouteResolver = (
  url: URL,
) => PublicSsrMode | null | undefined;

const STATIC_PUBLIC_PATHS = new Set([
  "/",
  "/campus",
  "/campus/map",
  "/news",
  "/notices",
  "/account/sign-in",
  "/guides/markdown-support",
  "/api-docs",
  "/usage/mobile",
  "/usage/bot",
  "/usage/mcp",
  "/usage/cli",
  "/privacy",
  "/terms",
]);
const STATIC_PUBLIC_ROOTS = ["/api/docs"];
const DIRECT_REQUEST_PATHS = new Set([
  "/campus/map/lessons",
  "/campus/map/records",
  "/campus/map/transit",
  "/campus/map/lite",
  "/error",
  "/usage",
  "/usage/",
  "/llms.txt",
  "/favicon.ico",
  "/open-graph.png",
  "/robots.txt",
  "/sitemap.xml",
]);

const PUBLIC_CATALOG_PATHS = new Set([
  "/catalog/courses",
  "/catalog/sections",
  "/catalog/teachers",
  "/catalog/links",
]);
const YOUNG_PUBLIC_PATH =
  /^\/(?:activities|catalog\/(?:young-events|young-organizers))(?:\/[^/]+)?$/;

/**
 * `/` is excluded alongside `/account/sign-in` even though both are in
 * `STATIC_PUBLIC_PATHS`. `/`'s page load is viewer-independent and its
 * anonymous HTML is fully cacheable, but serving that stored copy to a request
 * that carries a session would answer at the edge and never reach
 * `hooks.server.ts`, which is where an incomplete profile is redirected to
 * `/account/welcome` (`rendering-and-cache.cacheable-public-pages-14`). A
 * session-bearing request therefore still renders, and that render is cheap:
 * `/` reads only notices and activities, never the workspace overview.
 */
const VIEWER_DEPENDENT_STATIC_PATHS = new Set(["/", "/account/sign-in"]);

export function isViewerIndependentPublicPath(pathname: string) {
  return (
    PUBLIC_CATALOG_PATHS.has(pathname) ||
    Boolean(academicEntityPath(pathname)) ||
    YOUNG_PUBLIC_PATH.test(pathname) ||
    (!VIEWER_DEPENDENT_STATIC_PATHS.has(pathname) &&
      STATIC_PUBLIC_PATHS.has(pathname)) ||
    STATIC_PUBLIC_ROOTS.some((root) => matchesPathRoot(pathname, root))
  );
}

/** Pages whose imported facts follow the shared five-minute freshness budget. */
export const usesImportedCatalogData = (pathname: string) =>
  pathname === "/" ||
  YOUNG_PUBLIC_PATH.test(pathname) ||
  /^\/catalog\/(?:courses|sections|teachers|young-events|young-organizers)(?:\/|$)/.test(
    pathname,
  );

/** Date-sensitive pages cannot reuse yesterday's calendar seed or SWR body. */
export function publicSsrCacheHeaders(
  pathname: string,
  now = new Date(),
  renderStartedAt = now,
  dataDeadline?: number,
) {
  const youngPage = YOUNG_PUBLIC_PATH.test(pathname);
  /**
   * `/` server-renders nothing that depends on the clock beyond the Shanghai
   * calendar date — its activity list is scoped to today, and its shuttle
   * board and weather are fetched by the client from
   * `HOME_CAMPUS_NOW_PATH`. So it takes the full lifetime like any other
   * cacheable page, capped at the next Shanghai midnight so the stored copy
   * cannot outlive the day its activities were selected for.
   */
  const dayScopedPage = pathname === "/" || youngPage;
  if (pathname === "/news" || pathname === "/notices") {
    return {
      "Cache-Control": "public, max-age=0, s-maxage=60",
      "Cloudflare-CDN-Cache-Control": "public, max-age=60",
    };
  }
  const imported = usesImportedCatalogData(pathname);
  if (
    !imported &&
    !dayScopedPage &&
    !pathname.startsWith("/catalog/sections/")
  ) {
    return {
      "Cache-Control": PUBLIC_SSR_BROWSER_CACHE_CONTROL,
      "Cloudflare-CDN-Cache-Control": PUBLIC_SSR_PAGE_EDGE_CACHE_CONTROL,
    };
  }
  const midnight = nextShanghaiMidnightMs(now);
  const dateSensitive =
    dayScopedPage || pathname.startsWith("/catalog/sections/");
  const ttl = Math.min(
    youngPage
      ? 60
      : imported
        ? CACHE_POLICIES.catalog.freshSeconds
        : PUBLIC_SSR_SHARED_CACHE_MAX_AGE_SECONDS,
    dateSensitive ? Math.floor((midnight - now.getTime()) / 1000) : Infinity,
    dataDeadline === undefined
      ? Infinity
      : Math.floor((dataDeadline - now.getTime()) / 1000),
  );
  if (
    (dateSensitive && midnight !== nextShanghaiMidnightMs(renderStartedAt)) ||
    ttl <= 0
  ) {
    return {
      "Cache-Control": "private, no-store",
      "Cloudflare-CDN-Cache-Control": "no-store",
    };
  }
  return {
    "Cache-Control": `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0, stale-if-error=0`,
    "Cloudflare-CDN-Cache-Control": `public, max-age=${ttl}, stale-while-revalidate=0, stale-if-error=0`,
  };
}

const DYNAMIC_OR_PRIVATE_ROOTS = [
  INTERNAL_ROUTE_PREFIX,
  "/account",
  "/activities",
  "/admin",
  "/api",
  "/assistant",
  "/catalog",
  "/community",
  "/media/avatars",
  "/news",
  "/notices",
  "/oauth",
  "/search",
  "/workspace",
];

const LEGACY_CATALOG_PATH = /^\/(sections|courses|teachers)\/(.+)$/;
const LEGACY_SIGN_IN_PATH = "/signin";
const LEGACY_USER_CALENDAR_FEED_PATH = /^\/api\/users\/([^/]+)\/calendar\.ics$/;
const LEGACY_CALENDAR_SUBSCRIPTION_FEED_PATH =
  /^\/api\/calendar-subscriptions\/[^/]+\/calendar\.ics$/;

export function resolveLegacyCatalogRedirect(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const match = LEGACY_CATALOG_PATH.exec(url.pathname);
  if (!match) return null;
  return `/catalog/${match[1]}/${match[2]}${url.search}`;
}

export function resolveLegacySignInRedirect(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  if (url.pathname !== LEGACY_SIGN_IN_PATH) return null;
  return `/account/sign-in${url.search}`;
}

export function resolveLegacyCalendarFeedRedirect(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  const match = LEGACY_USER_CALENDAR_FEED_PATH.exec(url.pathname);
  if (!match) return null;
  return `/api/calendar-feeds/${match[1]}.ics${url.search}`;
}

export function isLegacyCalendarSubscriptionFeedRequest(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  return LEGACY_CALENDAR_SUBSCRIPTION_FEED_PATH.test(
    new URL(request.url).pathname,
  );
}

export function resolveCourseDetailTabQueryRedirect(request: Request) {
  return resolveCatalogDetailTabQueryRedirect(request, "courses");
}

export function resolveTeacherDetailTabQueryRedirect(request: Request) {
  return resolveCatalogDetailTabQueryRedirect(request, "teachers");
}

function matchesPathRoot(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`);
}

function acceptsHtml(request: Request) {
  const accept = request.headers.get("accept");
  return (
    !accept ||
    accept === "*/*" ||
    accept.includes("text/html") ||
    request.headers.get("sec-fetch-dest") === "document"
  );
}

export function shouldRoutePublicSsrCache(
  request: Request,
  mode: PublicSsrMode | null,
): mode is PublicSsrMode {
  if (mode === null || request.headers.has("authorization")) return false;
  return (
    !hasRequestAuthSignal(request.headers) ||
    (mode === "page" &&
      isViewerIndependentPublicPath(new URL(request.url).pathname))
  );
}

/** Cache only public navigation; explicit refreshes still run the loader. */
export function isCacheablePublicNavigation(request: Request) {
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    request.headers.has("authorization") ||
    hasRequestAuthSignal(request.headers) ||
    hasPersonalList(url.searchParams) ||
    !url.pathname.endsWith("/__data.json") ||
    request.headers.get(PUBLIC_NAVIGATION_REFRESH_HEADER) === "1"
  )
    return false;
  return isPublicNavigationPath(url.pathname.slice(0, -"/__data.json".length));
}

export function resolvePublicSsrMode(
  request: Request,
  resolveFeatureRoute?: PublicSsrRouteResolver,
): PublicSsrMode | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (!acceptsHtml(request)) return null;
  if (request.headers.has("authorization")) return null;

  const url = new URL(request.url);
  if (
    hasPersonalList(url.searchParams) ||
    url.pathname.endsWith("/__data.json")
  )
    return null;
  if (
    hasRequestAuthSignal(request.headers) &&
    !isViewerIndependentPublicPath(url.pathname)
  )
    return null;

  const featureMode = resolveFeatureRoute?.(url);
  if (featureMode !== undefined) return featureMode;

  if (academicEntityPath(url.pathname)) {
    return !url.search ? "page" : null;
  }

  if (
    url.pathname === "/catalog/links" ||
    YOUNG_PUBLIC_PATH.test(url.pathname)
  ) {
    return !url.search ? "page" : null;
  }

  if (
    STATIC_PUBLIC_PATHS.has(url.pathname) ||
    STATIC_PUBLIC_ROOTS.some((root) => matchesPathRoot(url.pathname, root))
  ) {
    return url.search ? null : "page";
  }

  if (
    DIRECT_REQUEST_PATHS.has(url.pathname) ||
    url.pathname.startsWith("/_app/") ||
    url.pathname.startsWith("/.well-known/") ||
    DYNAMIC_OR_PRIVATE_ROOTS.some((root) => matchesPathRoot(url.pathname, root))
  ) {
    return null;
  }

  return "not-found";
}

function cookieValue(cookieHeader: string | null, name: string) {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(valueParts.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function resolvePublicSsrLocale(request: Request): PublicSsrLocale {
  const cookieLocale = cookieValue(
    request.headers.get("cookie"),
    "NEXT_LOCALE",
  );
  if (cookieLocale === "en-us" || cookieLocale === "zh-cn") {
    return cookieLocale;
  }

  const languages = (request.headers.get("accept-language") ?? "")
    .split(",")
    .map((part) => {
      const [locale = "", quality] = part.trim().toLowerCase().split(";q=");
      return {
        locale,
        quality: quality === undefined ? 1 : Number.parseFloat(quality),
      };
    })
    .filter(({ quality }) => Number.isFinite(quality))
    .sort((left, right) => right.quality - left.quality);

  for (const { locale } of languages) {
    if (locale === "en-us" || locale.startsWith("en-")) return "en-us";
    if (locale === "zh-cn" || locale.startsWith("zh-")) return "zh-cn";
  }
  return "zh-cn";
}

export function removePublicSsrHeaders(headers: Headers) {
  headers.delete(PUBLIC_SSR_GENERATION_HEADER);
  headers.delete(PUBLIC_SSR_GENERATION_REPLICA_HEADER);
  headers.delete(PUBLIC_SSR_HEADER);
  headers.delete(PUBLIC_SSR_LOCALE_HEADER);
  headers.delete(PUBLIC_SSR_MODE_HEADER);
}

export function buildPublicNotFoundHtml(locale: PublicSsrLocale) {
  const copy =
    locale === "en-us"
      ? {
          backHome: "Back to home",
          description: "The page you requested does not exist.",
          title: "Page not found",
        }
      : {
          backHome: "返回首页",
          description: "你访问的页面不存在。",
          title: "页面不存在",
        };

  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${copy.title} - Life@USTC</title><style>html{color-scheme:light dark;font-family:ui-sans-serif,system-ui,sans-serif}body{display:grid;min-height:100vh;margin:0;place-items:center;background:#f8fafc;color:#0f172a}main{max-width:32rem;padding:2rem;text-align:center}p{color:#64748b}a{display:inline-block;margin-top:1rem;border-radius:.5rem;background:#0f172a;color:#fff;padding:.7rem 1rem;text-decoration:none}@media(prefers-color-scheme:dark){body{background:#020617;color:#f8fafc}p{color:#94a3b8}a{background:#f8fafc;color:#0f172a}}</style></head><body><main><h1>${copy.title}</h1><p>${copy.description}</p><a href="/">${copy.backHome}</a></main></body></html>`;
}
