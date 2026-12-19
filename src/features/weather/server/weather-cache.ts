import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { readKvJson, writeKvJson } from "@/lib/cache/kv-cache";
import { getCloudflarePublicCacheNamespace } from "@/lib/ports/runtime";
import type { WeatherSnapshot } from "./weather-types";

export function buildWeatherCacheKey(locationKey: string): string {
  return `weather:${locationKey}:v2`;
}

export async function readWeatherCache(
  locationKey: string,
): Promise<WeatherSnapshot | null> {
  const namespace = getCloudflarePublicCacheNamespace();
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
  const namespace = getCloudflarePublicCacheNamespace();
  if (!namespace) return;
  await writeKvJson(
    namespace,
    buildWeatherCacheKey(locationKey),
    snapshot,
    CACHE_POLICIES.weather,
  );
}
