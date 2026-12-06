import { getCloudflareRuntimeContext } from "@/lib/ports/runtime";

// Nested SvelteKit hooks inherit this request state across both Worker bundles.
const key = Symbol.for("life-ustc.public-data-deadline");

export function publicDataDeadline() {
  return getCloudflareRuntimeContext()?.requestCache.get(key) as
    | number
    | undefined;
}

export function recordPublicDataDeadline(expiresAt: number) {
  const context = getCloudflareRuntimeContext();
  if (!context || !Number.isFinite(expiresAt)) return;
  context.requestCache.set(
    key,
    Math.min(publicDataDeadline() ?? expiresAt, expiresAt),
  );
}
