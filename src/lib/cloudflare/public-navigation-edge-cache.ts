import {
  type CloudflareCache,
  getCloudflareNamedCache,
  getCloudflareRuntimeTaskScheduler,
} from "@/lib/adapters/cloudflare-runtime";
import { CATALOG_EDGE_CACHE_TAG } from "@/lib/catalog-edge-cache-tag";
import {
  isSuccessfulPublicNavigationData,
  PUBLIC_NAVIGATION_HEADER,
} from "@/lib/shell/public-navigation-contract";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";
import { PUBLIC_SSR_DEGRADED_HEADER } from "./public-ssr-gateway";

const CACHE_NAME = "life-ustc-public-navigation-v1";
const RENDER_TIME_HEADER = "x-life-navigation-render-time";
const TTL_MS = 60_000;

function expiry(pagePath: string, renderStartedAt: number) {
  const expires = renderStartedAt + TTL_MS;
  if (
    pagePath.startsWith("/catalog/young-events") ||
    pagePath.startsWith("/catalog/sections/")
  ) {
    return Math.min(expires, nextShanghaiMidnightMs(new Date(renderStartedAt)));
  }
  return expires;
}

function isCacheable(response: Response) {
  return (
    response.status === 200 &&
    !response.headers.has("set-cookie") &&
    response.headers.get(PUBLIC_SSR_DEGRADED_HEADER) !== "1" &&
    response.headers.get(PUBLIC_NAVIGATION_HEADER) === "1" &&
    response.headers.get("content-type")?.split(";", 1)[0].trim() ===
      "application/json"
  );
}

async function storeNavigation(
  cache: CloudflareCache,
  key: Request,
  response: Response,
  pagePath: string,
  renderStartedAt: number,
) {
  const body = await response.arrayBuffer();
  if (
    !isSuccessfulPublicNavigationData(
      JSON.parse(new TextDecoder().decode(body)),
    )
  )
    return;
  const ttl = Math.floor(
    (expiry(pagePath, renderStartedAt) - Date.now()) / 1000,
  );
  if (ttl <= 0) return;

  const headers = new Headers(response.headers);
  headers.set(RENDER_TIME_HEADER, String(renderStartedAt));
  headers.set("Cache-Control", `public, max-age=${ttl}`);
  headers.delete("CDN-Cache-Control");
  headers.delete("Cloudflare-CDN-Cache-Control");
  headers.delete("Vary");
  headers.delete("Content-Length");
  headers.delete("x-request-id");
  if (pagePath.startsWith("/catalog/")) {
    headers.set("Cache-Tag", CATALOG_EDGE_CACHE_TAG);
  } else {
    headers.delete("Cache-Tag");
  }
  await cache.put(key, new Response(body, { headers }));
}

export async function renderPublicNavigation(
  request: Request,
  version: string | undefined,
  render: () => Promise<Response>,
) {
  const schedule = getCloudflareRuntimeTaskScheduler();
  if (!version || !schedule) return render();

  const url = new URL(request.url);
  const pagePath = url.pathname.slice(0, -"/__data.json".length);
  url.pathname = `/_life-ustc-internal-cache/public-navigation/${version}${url.pathname}`;
  const key = new Request(url);
  let cache: CloudflareCache | undefined;
  try {
    cache = await getCloudflareNamedCache(CACHE_NAME);
    const cached = await cache?.match(key);
    if (cached) {
      const renderStartedAt = Number(cached.headers.get(RENDER_TIME_HEADER));
      const now = Date.now();
      if (
        renderStartedAt > 0 &&
        renderStartedAt <= now &&
        now < expiry(pagePath, renderStartedAt)
      ) {
        const response = new Response(cached.body, cached);
        response.headers.set(
          "Age",
          String(Math.floor((now - renderStartedAt) / 1000)),
        );
        response.headers.set("CF-Cache-Status", "HIT");
        response.headers.delete(RENDER_TIME_HEADER);
        return response;
      }
      void cached.body?.cancel().catch(() => {});
    }
  } catch {
    cache = undefined;
  }

  const renderStartedAt = Date.now();
  const rendered = await render();
  if (!cache || !isCacheable(rendered)) return rendered;
  // Only the cache write needs to inspect the complete SvelteKit envelope.
  schedule(
    storeNavigation(
      cache,
      key,
      rendered.clone(),
      pagePath,
      renderStartedAt,
    ).catch(() => {}),
  );
  const response = new Response(rendered.body, rendered);
  response.headers.set("CF-Cache-Status", "MISS");
  return response;
}
