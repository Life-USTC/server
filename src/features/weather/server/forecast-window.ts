import type { WeatherHourly } from "./weather-types";

// Project at read time so the same cache entry works across hour and day
// boundaries. Home needs only the first few points of the full series.
export function nextWeatherHours(
  hours: WeatherHourly[],
  now: number,
  limit = hours.length,
) {
  const next: WeatherHourly[] = [];
  const end = now + 24 * 60 * 60 * 1000;
  for (const hour of hours) {
    if (next.length >= limit) break;
    const at = Date.parse(hour.at);
    if (at >= now && at < end && Number.isFinite(hour.temperature)) {
      next.push(hour);
    }
  }
  return next;
}
