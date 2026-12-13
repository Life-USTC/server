import type {
  ProviderResult,
  WeatherLocation,
  WeatherSnapshot,
} from "./weather-types";

export function mergeWeatherSnapshots(
  location: WeatherLocation,
  amap: ProviderResult,
  openMeteo: ProviderResult,
): WeatherSnapshot | null {
  const primary = amap.ok ? amap.data : undefined;
  const forecast = openMeteo.ok ? openMeteo.data : undefined;
  const current = primary?.current ?? forecast?.current;
  const hourly = forecast?.hourly ?? [];
  const days = primary?.daily.length ? primary.daily : (forecast?.daily ?? []);
  const daily = [...new Map(days.map((day) => [day.date, day])).values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7);

  const providers: WeatherSnapshot["providers"] = [];
  if (current?.source === "amap" || primary?.daily.length)
    providers.push("amap");
  if (
    current?.source === "open-meteo" ||
    hourly.length ||
    (!primary?.daily.length && daily.length)
  )
    providers.push("open-meteo");
  if (!providers.length) return null;

  return {
    location: {
      key: location.key,
      name: location.name,
      adcode: location.amapAdcode,
    },
    fetchedAt: new Date().toISOString(),
    providers,
    current: current ?? {
      temperature: null,
      condition: { text: "未知", icon: "unknown" },
    },
    hourly,
    daily,
    alerts: [],
    extensions: {
      amap: amap.ok ? amap.raw : undefined,
      openMeteo: openMeteo.ok ? openMeteo.raw : undefined,
    },
  };
}
