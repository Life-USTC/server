import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { fetchAmapWeather } from "./amap-adapter";
import { nextWeatherHours } from "./forecast-window";
import { fetchOpenMeteoWeather } from "./open-meteo-adapter";
import { readWeatherCache, writeWeatherCache } from "./weather-cache";
import { writeWeatherHistory } from "./weather-history";
import { mergeWeatherSnapshots } from "./weather-merge";
import { getWeatherLocation, type WeatherSnapshot } from "./weather-types";

const SNAPSHOT_FRESHNESS_MS = CACHE_POLICIES.weather.freshSeconds * 1000;

export async function getWeatherSnapshot(
  locationKey: string,
): Promise<WeatherSnapshot | null> {
  const cached = await readWeatherCache(locationKey);
  const cacheAge = cached ? Date.now() - Date.parse(cached.fetchedAt) : NaN;
  const snapshot =
    cached && cacheAge >= 0 && cacheAge < SNAPSHOT_FRESHNESS_MS
      ? cached
      : await refreshWeatherSnapshot(locationKey);
  if (!snapshot) return null;

  return { ...snapshot, hourly: nextWeatherHours(snapshot.hourly, Date.now()) };
}

export async function refreshWeatherSnapshot(
  locationKey: string,
): Promise<WeatherSnapshot | null> {
  const location = getWeatherLocation(locationKey);
  if (!location) return null;

  const [amap, openMeteo] = await Promise.all([
    fetchAmapWeather(location),
    fetchOpenMeteoWeather(location),
  ]);

  const snapshot = mergeWeatherSnapshots(location, amap, openMeteo);
  if (!snapshot) return null;

  await writeWeatherCache(locationKey, snapshot);
  await writeWeatherHistory(snapshot);

  return snapshot;
}
