import {
  activityNavigationPath,
  hasPersonalList,
} from "@/lib/navigation/directory";
import {
  isPublicNavigationPath,
  isSuccessfulPublicNavigationData,
  PUBLIC_NAVIGATION_HEADER,
  PUBLIC_NAVIGATION_REFRESH_HEADER,
} from "./public-navigation-contract";

const entries = new Map<
  string,
  { body: ArrayBuffer; exp: number; status: number; type: string | null }
>();
let generation = 0;

function pagePath(pathname: string) {
  if (pathname === "/__data.json") return "/";
  if (!pathname.endsWith("/__data.json")) return "";
  return pathname.slice(0, -"/__data.json".length) || "/";
}

function lifetime(pathname: string, now: number) {
  const path = activityNavigationPath(pathname);
  if (
    pathname !== "/catalog/exams" &&
    path !== "/activities" &&
    !path.startsWith("/activities/") &&
    !pathname.startsWith("/catalog/young-organizers") &&
    !pathname.startsWith("/catalog/sections/")
  ) {
    return 300_000;
  }
  const shanghai = new Date(now + 8 * 3_600_000);
  const left =
    86_400_000 -
    ((shanghai.getUTCHours() * 3600 +
      shanghai.getUTCMinutes() * 60 +
      shanghai.getUTCSeconds()) *
      1000 +
      shanghai.getUTCMilliseconds());
  return Math.min(60_000, left);
}

/** Reuses one tab's public navigation responses. HTTP responses stay no-store. */
export async function cachedPublicNavigationFetch(
  original: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  now = Date.now(),
  locale = "",
): Promise<Response> {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    globalThis.location?.href,
  );
  const method = (
    init?.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  if (
    method === "POST" &&
    url.origin === globalThis.location?.origin &&
    (url.pathname === "/account/sign-out" ||
      url.pathname === "/api/auth/sign-out")
  ) {
    const response = await original(input, init);
    if (response.ok || response.status === 303) clearPublicNavigationCache();
    return response;
  }
  const path = pagePath(url.pathname);
  if (
    method !== "GET" ||
    !path ||
    hasPersonalList(url.searchParams) ||
    !isPublicNavigationPath(path)
  ) {
    return original(input, init);
  }
  const mask = url.searchParams.get("x-sveltekit-invalidated");
  const prefix = `${locale} ${url.origin}${url.pathname}`;
  const pageUrl = new URL(url);
  pageUrl.pathname = path;
  pageUrl.searchParams.delete("x-sveltekit-invalidated");
  const refreshCurrentPage =
    !globalThis.location ||
    pageUrl.href === globalThis.location.href.split("#", 1)[0];
  if (mask !== null && /^1+$/.test(mask) && refreshCurrentPage) {
    generation++;
    for (const key of entries.keys()) {
      if (key.startsWith(prefix)) entries.delete(key);
    }
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set(PUBLIC_NAVIGATION_REFRESH_HEADER, "1");
    return original(input, { ...init, headers, cache: "no-store" });
  }
  const key = prefix + url.search;
  const hit = entries.get(key);
  if (hit && hit.exp > now) {
    return new Response(hit.body, {
      headers: hit.type ? { "content-type": hit.type } : {},
      status: hit.status,
    });
  }
  const requestGeneration = generation;
  const response = await original(input, { ...init, cache: "no-store" });
  if (
    !response.ok ||
    response.headers.get(PUBLIC_NAVIGATION_HEADER) !== "1" ||
    response.headers.get("content-type")?.split(";", 1)[0].trim() !==
      "application/json"
  ) {
    return response;
  }
  // Streaming data may fail after its first node. Leave its body untouched.
  const body = await response.arrayBuffer();
  let reusable = false;
  try {
    reusable = isSuccessfulPublicNavigationData(
      JSON.parse(new TextDecoder().decode(body)),
    );
  } catch {
    // Preserve the response so SvelteKit owns malformed-protocol handling.
  }
  if (!reusable || requestGeneration !== generation) {
    return new Response(body, response);
  }
  // The shared response has already spent part of its lifetime at the edge.
  // Count that age, including the original Shanghai midnight boundary.
  const ageHeader = response.headers.get("age");
  const ageMs =
    ageHeader && /^\d+$/.test(ageHeader) ? Number(ageHeader) * 1000 : 0;
  const remaining = lifetime(path, now - ageMs) - ageMs;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return new Response(body, response);
  }
  entries.set(key, {
    body,
    exp: now + remaining,
    status: response.status,
    type: response.headers.get("content-type"),
  });
  if (entries.size > 40) entries.delete(entries.keys().next().value ?? key);
  return new Response(body, {
    headers: response.headers,
    status: response.status,
  });
}

/** Drop stored entries and prevent outstanding responses from restoring them. */
export function clearPublicNavigationCache() {
  generation++;
  entries.clear();
}
