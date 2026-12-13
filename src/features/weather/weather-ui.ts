import { formatShanghaiTime } from "@/lib/time/shanghai-format";
import type {
  WeatherCondition,
  WeatherDaily,
  WeatherHourly,
} from "./server/weather-types";

/** Lucide icon names used by the weather page. */
export type WeatherIconName =
  | "sun"
  | "cloud-sun"
  | "cloud"
  | "cloudy"
  | "cloud-fog"
  | "cloud-drizzle"
  | "cloud-rain"
  | "cloud-snow"
  | "cloud-hail"
  | "cloud-lightning";

function wmoIcon(icon: string): WeatherIconName | undefined {
  const match = /^wmo-(\d+)$/.exec(icon);
  if (!match) return undefined;
  const code = Number(match[1]);
  if (code === 0 || code === 1) return "sun";
  if (code === 2) return "cloud-sun";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "cloud-fog";
  if (code >= 51 && code <= 57) return "cloud-drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))
    return "cloud-rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return "cloud-snow";
  if (code >= 95 && code <= 99) return "cloud-lightning";
  return undefined;
}

function textIcon(text: string): WeatherIconName | undefined {
  if (text.includes("雷")) return "cloud-lightning";
  if (text.includes("冰雹")) return "cloud-hail";
  if (text.includes("雪")) return "cloud-snow";
  if (text.includes("毛毛雨") || text.includes("阵雨")) return "cloud-drizzle";
  if (text.includes("雨")) return "cloud-rain";
  if (text.includes("雾") || text.includes("霾")) return "cloud-fog";
  if (text.includes("阴")) return "cloudy";
  if (text.includes("多云")) return "cloud-sun";
  if (text.includes("晴")) return "sun";
  return undefined;
}

export function weatherConditionIcon(
  condition: WeatherCondition,
): WeatherIconName {
  return (
    wmoIcon(condition.icon) ?? textIcon(condition.text) ?? ("cloud" as const)
  );
}

export function temperatureRangePositions(days: WeatherDaily[]) {
  const low = Math.min(...days.map((day) => day.temperatureLow));
  const high = Math.max(...days.map((day) => day.temperatureHigh));
  const span = high - low;
  if (!span) return days.map(() => ({ left: 0, width: 100 }));
  return days.map((day) => ({
    left: round1(((day.temperatureLow - low) / span) * 100),
    width: round1(((day.temperatureHigh - day.temperatureLow) / span) * 100),
  }));
}

type HourlyChartPoint = {
  x: number;
  y: number;
  temperature: number;
};

const HOUR = 3_600_000;
const PLOT_TOP = 24;
const PLOT_HEIGHT = 94;
const BASELINE = PLOT_TOP + PLOT_HEIGHT + 21;
const LABEL_SPACING = 64;

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Catmull-Rom spline converted to cubic Bézier segments. */
function smoothPath(points: HourlyChartPoint[]): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  let path = `M${round1(first.x)},${round1(first.y)}`;
  if (points.length === 1) return path;
  for (let i = 0; i < rest.length; i++) {
    const p0 = points[i - 1] ?? first;
    const p1 = points[i];
    const p2 = rest[i];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path +=
      `C${round1(c1x)},${round1(c1y)} ` +
      `${round1(c2x)},${round1(c2y)} ` +
      `${round1(p2.x)},${round1(p2.y)}`;
  }
  return path;
}

// Use elapsed time for the horizontal scale. A missing hour is a break in
// the line, not an invitation to interpolate a temperature or a rain chance.
export function buildHourlyChartGeometry(
  hours: WeatherHourly[],
  width: number,
) {
  const temperatures = hours.map((hour) => hour.temperature);
  const low = Math.min(...temperatures);
  const high = Math.max(...temperatures);
  const times = hours.map((hour) => Date.parse(hour.at));
  const start = times[0] ?? 0;
  const span = (times.at(-1) ?? start) - start;
  const xAt = (offset: number) =>
    round1(span ? 4 + (offset / span) * (width - 8) : width / 2);
  const points = hours.map(({ temperature }, i) => ({
    x: xAt(times[i] - start),
    y: round1(
      PLOT_TOP +
        PLOT_HEIGHT *
          (high === low ? 0.5 : (high - temperature) / (high - low)),
    ),
    temperature,
  }));

  const isolated: HourlyChartPoint[] = [];
  const lines: string[] = [];
  const fills: string[] = [];
  let first = 0;
  for (let i = 0; i < points.length; i++) {
    if (i + 1 < points.length && times[i + 1] - times[i] <= HOUR) continue;
    if (i === first) isolated.push(points[i]);
    else {
      const path = smoothPath(points.slice(first, i + 1));
      lines.push(path);
      fills.push(
        `${path}L${points[i].x},${BASELINE}L${points[first].x},${BASELINE}Z`,
      );
    }
    first = i + 1;
  }

  const barWidth = round1(Math.min(20, (width / (1 + span / HOUR)) * 0.5));
  const bars = hours.flatMap(({ precipitationProbability: probability }, i) => {
    if (probability == null || probability <= 0) return [];
    const height = round1((Math.min(probability, 100) * PLOT_HEIGHT) / 100);
    return [
      {
        x: round1(
          Math.max(0, Math.min(points[i].x - barWidth / 2, width - barWidth)),
        ),
        y: round1(BASELINE - height),
        width: barWidth,
        height,
      },
    ];
  });

  // Axis labels describe time even between disconnected groups of readings.
  const intervals = Math.min(
    span ? Math.max(1, Math.floor(span / HOUR)) : 0,
    Math.max(1, Math.floor((width - 8) / LABEL_SPACING)),
  );
  const labels = Array.from(
    { length: points.length ? intervals + 1 : 0 },
    (_, i) => {
      const offset =
        i === intervals
          ? span
          : Math.round((i * span) / intervals / HOUR) * HOUR;
      return {
        x: xAt(offset),
        text: formatShanghaiTime(new Date(start + offset)),
        anchor:
          span && i === 0
            ? "start"
            : span && i === intervals
              ? "end"
              : "middle",
      };
    },
  );
  const extremes = !points.length
    ? []
    : high === low
      ? [points[Math.floor(points.length / 2)]]
      : [points[temperatures.indexOf(high)], points[temperatures.indexOf(low)]];
  return {
    height: BASELINE + 22,
    baseline: BASELINE,
    points,
    isolated,
    bars,
    labels,
    temperatures: extremes.map((point, i) => ({
      x: Math.min(width - 17, Math.max(17, point.x)),
      y: point.y + (i === 0 ? -8 : 14),
      text: `${Math.round(point.temperature)}°`,
    })),
    line: lines.join(""),
    area: fills.join(""),
  };
}
