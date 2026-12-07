import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { CATALOG_EDGE_CACHE_TAG } from "@/lib/catalog-edge-cache-tag";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";

export const PUBLIC_CATALOG_CACHE_CONTROL =
  "public, max-age=0, must-revalidate";

export const PUBLIC_CATALOG_CDN_CACHE_CONTROL = `public, max-age=${CACHE_POLICIES.catalog.freshSeconds}`;

export const PUBLIC_CATALOG_HEADERS = {
  "Cache-Control": PUBLIC_CATALOG_CACHE_CONTROL,
  "Cache-Tag": CATALOG_EDGE_CACHE_TAG,
  "Cloudflare-CDN-Cache-Control": PUBLIC_CATALOG_CDN_CACHE_CONTROL,
} as const;

export function currentSemesterCacheHeaders(referenceDate: Date) {
  const now = shanghaiDayjs(referenceDate);
  const secondsUntilNextShanghaiDay = Math.max(
    1,
    now.add(1, "day").startOf("day").diff(now, "second"),
  );
  return {
    "Cache-Control": "public, max-age=0",
    "Cache-Tag": CATALOG_EDGE_CACHE_TAG,
    "Cloudflare-CDN-Cache-Control": `public, max-age=${Math.min(secondsUntilNextShanghaiDay, CACHE_POLICIES.catalog.freshSeconds)}`,
  } as const;
}

export const PUBLIC_SEARCH_CACHE_HEADERS = {
  "Cache-Control": PUBLIC_CATALOG_CACHE_CONTROL,
  "Cache-Tag": CATALOG_EDGE_CACHE_TAG,
  "Cloudflare-CDN-Cache-Control": "public, max-age=120",
} as const;

// All catalog HTTP representations share the same budget and purge tag.
export const PUBLIC_BUS_CACHE_HEADERS = PUBLIC_CATALOG_HEADERS;

export const TIME_SENSITIVE_PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
  Vary: "Accept-Language, Cookie",
} as const;

export const PRIVATE_LOCALE_CATALOG_HEADERS = {
  "Cache-Control": "private, no-store",
  "Cloudflare-CDN-Cache-Control": "no-store",
  Vary: "Accept-Language, Cookie",
} as const;
