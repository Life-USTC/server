import { logAppEvent } from "@/lib/log/app-logger";

export const LIFE_USTC_STATIC_ORIGIN = "https://static.life-ustc.tiankaima.dev";

const STATIC_ASSET_FETCH_TIMEOUT_MS = 4_000;

export function getLifeUstcStaticUrl(pathname: string) {
  const normalizedPath = pathname.replace(/^\/+/, "");
  return `${LIFE_USTC_STATIC_ORIGIN}/${normalizedPath}`;
}

export async function fetchRequiredLifeUstcStaticJson<T>(
  pathname: string,
): Promise<T> {
  const url = getLifeUstcStaticUrl(pathname);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new Error(`Static asset request timeout: ${url}`));
  }, STATIC_ASSET_FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Static asset request failed: ${response.status} ${url}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function fetchLifeUstcStaticJson<T>(
  pathname: string,
  fallback: T,
): Promise<T> {
  try {
    return await fetchRequiredLifeUstcStaticJson<T>(pathname);
  } catch (error) {
    logAppEvent(
      "warn",
      "Failed to load Life@USTC static JSON",
      { source: "life-ustc-static", pathname },
      error,
    );
    return fallback;
  }
}
