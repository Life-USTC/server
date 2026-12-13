import { isRecord } from "@/lib/is-record";
import { getOptionalTrimmedEnv } from "@/lib/ports/env";
import { isCampusDateKey } from "@/lib/time/campus-date";
import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  type ProviderResult,
  percentage,
  type WeatherDaily,
  type WeatherLocation,
  type WeatherReadings,
} from "./weather-types";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

// Amap encodes numbers as strings. Empty strings, booleans and arrays also
// coerce to zero in JavaScript, but none is a temperature.
function reading(value: unknown) {
  if (typeof value === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) {
    value = Number(value);
  }
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function condition(value: unknown) {
  return { text: text(value) ?? "未知", icon: "unknown" };
}

function current(raw: unknown): WeatherReadings["current"] {
  if (!isRecord(raw) || !Array.isArray(raw.lives)) return;
  const live: unknown = raw.lives[0];
  if (!isRecord(live)) return;
  const temperature = reading(live.temperature);
  if (temperature === undefined) return;

  const timestamp =
    typeof live.reporttime === "string" ? live.reporttime : undefined;
  // Amap supplies a Beaufort level such as "≤3".
  const wind = reading(
    text(live.windpower)?.replace(/^≤/, "") ?? live.windpower,
  );
  return {
    source: "amap",
    temperature,
    observedAt:
      timestamp && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timestamp)
        ? parseDateInput(timestamp)?.toISOString()
        : undefined,
    humidity: percentage(reading(live.humidity)),
    windDirection: text(live.winddirection),
    windSpeed: wind !== undefined && wind >= 0 ? wind : undefined,
    condition: condition(live.weather),
  };
}

function daily(raw: unknown): WeatherDaily[] {
  if (!isRecord(raw) || !Array.isArray(raw.forecasts)) return [];
  const forecast: unknown = raw.forecasts[0];
  if (!isRecord(forecast) || !Array.isArray(forecast.casts)) return [];
  const days: WeatherDaily[] = [];
  for (const cast of forecast.casts) {
    if (!isRecord(cast)) continue;
    const date = text(cast.date);
    const day = reading(cast.daytemp);
    const night = reading(cast.nighttemp);
    if (!isCampusDateKey(date) || day === undefined || night === undefined)
      continue;
    days.push({
      date,
      temperatureHigh: Math.max(day, night),
      temperatureLow: Math.min(day, night),
      condition: condition(cast.dayweather),
    });
  }
  return days;
}

export async function fetchAmapWeather(
  location: WeatherLocation,
): Promise<ProviderResult> {
  const key = getOptionalTrimmedEnv("AMAP_API_KEY");
  if (!key) {
    return { ok: false, error: new Error("AMAP_API_KEY is not configured") };
  }

  const request = async (extensions: "base" | "all") => {
    const url = new URL("https://restapi.amap.com/v3/weather/weatherInfo");
    url.searchParams.set("key", key);
    url.searchParams.set("city", location.amapAdcode);
    url.searchParams.set("extensions", extensions);
    try {
      const response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Amap HTTP ${response.status}`);
      return { ok: true as const, raw: (await response.json()) as unknown };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error : new Error(String(error)),
      };
    }
  };

  // The two endpoints cover different readings. Preserve either partial
  // success and keep calls sequential for Amap's per-second rate limit.
  const base = await request("base");
  const all = await request("all");
  if (!base.ok && !all.ok) return base;

  const raw = {
    ...(base.ok && { livesBase: base.raw }),
    ...(all.ok && { forecastsAll: all.raw }),
  };
  return {
    ok: true,
    data: { current: current(raw.livesBase), daily: daily(raw.forecastsAll) },
    raw,
  };
}
