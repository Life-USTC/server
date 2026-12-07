import { AsyncLocalStorage } from "node:async_hooks";
import { getCloudflareRuntimeContext } from "@/lib/ports/runtime";
import { CACHE_POLICIES } from "./cache-policy";

// Nested SvelteKit hooks inherit this request state across both Worker bundles.
const key = Symbol.for("life-ustc.public-data-deadline");
const dependencies = new AsyncLocalStorage<{ deadline?: number }>();

/** Track only reads made by this loader, excluding parallel page modules. */
export async function withPublicDataDependencies<T>(load: () => Promise<T>) {
  const scope: { deadline?: number } = {};
  const value = await dependencies.run(scope, load);
  return { value, deadline: scope.deadline };
}

export function publicDataDeadline() {
  return getCloudflareRuntimeContext()?.requestCache.get(key) as
    | number
    | undefined;
}

export function recordPublicDataDeadline(expiresAt: number) {
  if (!Number.isFinite(expiresAt)) return;
  const scope = dependencies.getStore();
  if (scope) scope.deadline = Math.min(scope.deadline ?? expiresAt, expiresAt);
  const context = getCloudflareRuntimeContext();
  if (!context) return;
  context.requestCache.set(
    key,
    Math.min(publicDataDeadline() ?? expiresAt, expiresAt),
  );
}

/** HTTP responses must not restart the lifetime of already cached catalog facts. */
export function capPublicCatalogCacheHeaders(headers: Headers) {
  if (
    !headers
      .get("Cache-Tag")
      ?.split(/[,\s]+/)
      .includes("catalog")
  )
    return;
  const browser = headers.get("Cache-Control") ?? "";
  const shared = headers.get("Cloudflare-CDN-Cache-Control") ?? "";
  if (/\b(?:private|no-store)\b/.test(browser + shared)) return;
  const maxAge = shared.match(/(?:^|,)\s*max-age=(\d+)/)?.[1];
  if (maxAge === undefined) return;
  const deadline = publicDataDeadline();
  const seconds = Math.min(
    Number(maxAge),
    CACHE_POLICIES.catalog.freshSeconds,
    deadline === undefined
      ? Infinity
      : Math.floor((deadline - Date.now()) / 1000),
  );
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.set(
    "Cloudflare-CDN-Cache-Control",
    seconds > 0 ? `public, max-age=${seconds}` : "no-store",
  );
}
