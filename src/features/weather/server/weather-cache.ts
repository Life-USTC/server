import { cacheKey } from "@/lib/cache/cache-key";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { readKvJson, writeKvJson } from "@/lib/cache/kv-cache";
import { getCloudflareWeatherNamespace } from "@/lib/ports/runtime";
import type { WeatherSnapshot } from "./weather-types";

export function buildWeatherCacheKey(locationKey: string): string {
  return cacheKey("weather", locationKey, "snapshot-v2");
}

export async function readWeatherCache(
  locationKey: string,
): Promise<WeatherSnapshot | null> {
  const namespace = getCloudflareWeatherNamespace();
  if (!namespace) return null;
  return readKvJson<WeatherSnapshot>(
    namespace,
    buildWeatherCacheKey(locationKey),
    CACHE_POLICIES.weather,
  );
}

export async function writeWeatherCache(
  locationKey: string,
  snapshot: WeatherSnapshot,
): Promise<void> {
  const namespace = getCloudflareWeatherNamespace();
  if (!namespace) return;
  await writeKvJson(
    namespace,
    buildWeatherCacheKey(locationKey),
    snapshot,
    CACHE_POLICIES.weather,
  );
}
