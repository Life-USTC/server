import { SHELL_BOOTSTRAP_PATH } from "@/lib/navigation/internal-routes";
import { ACTIVITY_HEADER, type ClientActivity } from "./activity-header";

const dataSuffix = "/__data.json";
const backgroundNavigation = new Map<string, number>();

function navigationAddress(url: URL) {
  url.hash = "";
  url.search = url.searchParams.toString();
  return url.href;
}

/** Mark component-owned preloads such as restoring previously loaded rows. */
export async function preloadInBackground<T>(
  href: string,
  load: () => Promise<T>,
): Promise<T> {
  const key = navigationAddress(new URL(href, location.href));
  backgroundNavigation.set(key, (backgroundNavigation.get(key) ?? 0) + 1);
  try {
    return await load();
  } finally {
    const remaining = (backgroundNavigation.get(key) ?? 1) - 1;
    if (remaining) backgroundNavigation.set(key, remaining);
    else backgroundNavigation.delete(key);
  }
}

/** Preserve request behavior while describing known browser background reads. */
export function browserActivityInit(
  input: RequestInfo | URL,
  init?: RequestInit,
): RequestInit | undefined {
  const raw = input instanceof Request ? input.url : String(input);
  const webdriver = navigator.webdriver;
  if (!webdriver && !raw.includes(dataSuffix)) return init;
  let url: URL;
  try {
    url = new URL(raw, location.href);
  } catch {
    return init;
  }
  if (url.origin !== location.origin) return init;
  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined),
  );

  let activity: ClientActivity | undefined;
  const siteOperation =
    url.pathname === SHELL_BOOTSTRAP_PATH ||
    url.pathname.endsWith(dataSuffix) ||
    /^\/(?:$|(?:api|account|workspace|catalog|campus|community|news|search)(?:\/|$))/.test(
      url.pathname,
    );
  if (webdriver && siteOperation) {
    activity = "development";
  } else if (url.pathname.endsWith(dataSuffix)) {
    const invalidated = url.searchParams.get("x-sveltekit-invalidated");
    const trailingSlash = url.searchParams.has("x-sveltekit-trailing-slash");
    url.pathname =
      url.pathname.slice(0, -dataSuffix.length) + (trailingSlash ? "/" : "") ||
      "/";
    url.searchParams.delete("x-sveltekit-invalidated");
    url.searchParams.delete("x-sveltekit-trailing-slash");
    const target = navigationAddress(url);
    if (
      document.visibilityState !== "visible" ||
      headers.get("purpose") === "prefetch" ||
      headers.get("sec-purpose")?.includes("prefetch") ||
      backgroundNavigation.has(target) ||
      (invalidated && target === navigationAddress(new URL(location.href)))
    ) {
      activity = "background";
    }
  }
  if (!activity) return init;
  headers.set(ACTIVITY_HEADER, activity);
  return { ...init, headers };
}
