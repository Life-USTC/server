import { isRecord } from "@/lib/is-record";
import { isCampusDateKey } from "@/lib/time/campus-date";
import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  type ProviderResult,
  percentage,
  type WeatherDaily,
  type WeatherHourly,
  type WeatherLocation,
  type WeatherReadings,
} from "./weather-types";

// https://open-meteo.com/en/docs#weathervariables
const WMO_CODE_TO_TEXT: Record<number, string> = {
  0: "晴",
  1: "主要晴朗",
  2: "多云",
  3: "阴",
  45: "雾",
  48: "雾凇",
  51: "小雨",
  53: "中雨",
  55: "大雨",
  56: "冻毛毛雨",
  57: "强冻毛毛雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  66: "冻雨",
  67: "强冻雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  77: "米雪",
  80: "小阵雨",
  81: "阵雨",
  82: "强阵雨",
  85: "小阵雪",
  86: "强阵雪",
  95: "雷雨",
  96: "雷雨伴冰雹",
  97: "强雷雨",
  99: "雷雨伴冰雹",
};

function condition(code: unknown) {
  if (typeof code !== "number" || !Number.isInteger(code) || code < 0) {
    return { text: "未知", icon: "unknown" };
  }
  return { text: WMO_CODE_TO_TEXT[code] ?? "未知", icon: `wmo-${code}` };
}

function reading(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function series(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function current(data: unknown): WeatherReadings["current"] {
  if (!isRecord(data)) return;
  const temperature = reading(data.temperature_2m);
  if (temperature === undefined) return;
  return {
    source: "open-meteo",
    temperature,
    humidity: percentage(data.relative_humidity_2m),
    condition: condition(data.weather_code),
  };
}

// Open-Meteo reports Shanghai local hours without a UTC offset.
function hourlyTime(time: unknown) {
  if (typeof time !== "string") return;
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?(Z|[+-]\d{2}:\d{2})?$/.exec(time);
  if (!match) return;
  const timestamp = match[1] + (match[2] ?? ":00") + (match[3] ?? "+08:00");
  return parseDateInput(timestamp) ? timestamp : undefined;
}

function hourly(data: unknown): WeatherHourly[] {
  if (!isRecord(data)) return [];
  const temperatures = series(data.temperature_2m);
  const codes = series(data.weather_code);
  const probabilities = series(data.precipitation_probability);
  const amounts = series(data.precipitation);
  const hours = new Map<number, WeatherHourly>();
  for (const [i, time] of series(data.time).entries()) {
    const at = hourlyTime(time);
    const temperature = reading(temperatures[i]);
    if (!at || temperature === undefined) continue;
    const amount = reading(amounts[i]);
    hours.set(Date.parse(at), {
      at,
      temperature,
      condition: condition(codes[i]),
      precipitationProbability: percentage(probabilities[i]),
      precipitationAmount:
        amount !== undefined && amount >= 0 ? amount : undefined,
    });
  }
  return [...hours].sort(([a], [b]) => a - b).map(([, hour]) => hour);
}

function daily(data: unknown): WeatherDaily[] {
  if (!isRecord(data)) return [];
  const highs = series(data.temperature_2m_max);
  const lows = series(data.temperature_2m_min);
  const codes = series(data.weather_code);
  const days: WeatherDaily[] = [];
  for (const [i, date] of series(data.time).entries()) {
    const temperatureHigh = reading(highs[i]);
    const temperatureLow = reading(lows[i]);
    if (
      typeof date !== "string" ||
      !isCampusDateKey(date) ||
      temperatureHigh === undefined ||
      temperatureLow === undefined ||
      temperatureLow > temperatureHigh
    )
      continue;
    days.push({
      date,
      temperatureHigh,
      temperatureLow,
      condition: condition(codes[i]),
    });
  }
  return days;
}

export async function fetchOpenMeteoWeather(
  location: WeatherLocation,
): Promise<ProviderResult> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(location.openMeteoLat));
  url.searchParams.set("longitude", String(location.openMeteoLon));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure",
  );
  url.searchParams.set(
    "hourly",
    "temperature_2m,weather_code,precipitation_probability,precipitation",
  );
  url.searchParams.set(
    "daily",
    "temperature_2m_max,temperature_2m_min,weather_code",
  );
  url.searchParams.set("timezone", "Asia/Shanghai");
  url.searchParams.set("forecast_days", "7");

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return {
        ok: false,
        error: new Error(`Open-Meteo HTTP ${response.status}`),
      };
    }
    const raw: unknown = await response.json();
    const data = isRecord(raw) && !raw.error ? raw : {};
    return {
      ok: true,
      data: {
        current: current(data.current),
        hourly: hourly(data.hourly),
        daily: daily(data.daily),
      },
      raw,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}
