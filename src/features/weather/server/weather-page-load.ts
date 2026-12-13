import { weatherConditionIcon } from "@/features/weather/weather-ui";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import type { AppPageLoadEvent } from "@/lib/shell/page-load-types";
import {
  createShanghaiDateTimeFormatter,
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import { formatMessage } from "@/shared/lib/format-message";
import { weatherText, windDirection } from "./weather-presentation";
import { getWeatherSnapshot } from "./weather-service";
import {
  WEATHER_LOCATIONS,
  type WeatherCondition,
  type WeatherSnapshot,
} from "./weather-types";

export type WeatherCopy = ReturnType<typeof getMessages>["weather"];
export type WeatherPageLocation = Awaited<
  ReturnType<typeof loadWeatherPage>
>["locations"][number];
export type WeatherPageHour = ReturnType<typeof forecast>["hourly"][number];

function forecast(snapshot: WeatherSnapshot, locale: AppLocale, today: string) {
  const copy = getMessages(locale).weather;
  const weekday = createShanghaiDateTimeFormatter(locale, { weekday: "short" });
  const date = createShanghaiDateTimeFormatter(locale, {
    day: "numeric",
    month: "short",
  });
  function clock(value: string) {
    const at = new Date(value);
    const time = formatShanghaiTime(at);
    return formatShanghaiDate(at) === today
      ? time
      : `${date.format(at)} ${time}`;
  }
  function condition(value?: WeatherCondition) {
    if (!value) return;
    return {
      text: weatherText(value, locale),
      icon: weatherConditionIcon(value),
    };
  }

  const { current } = snapshot;
  const daily = snapshot.daily
    .filter((day) => day.date >= today)
    .slice(0, 7)
    .map((day) => ({
      ...day,
      label:
        day.date === today ? copy.today : weekday.format(new Date(day.date)),
      condition: condition(day.condition),
    }));
  const range = daily.find((day) => day.date === today);
  return {
    updatedAt: formatMessage(copy.updatedAt, {
      value: clock(snapshot.fetchedAt),
    }),
    providers: snapshot.providers.map((provider) =>
      provider === "amap" ? copy.amap : copy.openMeteo,
    ),
    current: {
      temperature: current.temperature,
      condition: condition(current.condition),
      observation:
        current.source === "amap"
          ? current.observedAt
            ? formatMessage(copy.observedAt, {
                value: clock(current.observedAt),
              })
            : copy.observed
          : current.source === "open-meteo"
            ? copy.modeled
            : undefined,
      range: range
        ? formatMessage(copy.todayRange, {
            high: String(Math.round(range.temperatureHigh)),
            low: String(Math.round(range.temperatureLow)),
          })
        : undefined,
      feelsLike: current.feelsLike,
      humidity: current.humidity,
      wind:
        current.windDirection && current.windSpeed != null
          ? formatMessage(copy.wind, {
              direction: windDirection(current.windDirection, locale),
              value: String(current.windSpeed),
            })
          : undefined,
    },
    hourly: snapshot.hourly.map((hour) => ({
      ...hour,
      condition: condition(hour.condition),
    })),
    daily,
    alerts: snapshot.alerts,
  };
}

export async function loadWeatherPage({
  locals: { locale },
}: AppPageLoadEvent) {
  const snapshots = await Promise.all(
    WEATHER_LOCATIONS.map((location) => getWeatherSnapshot(location.key)),
  );
  const today = formatShanghaiDate(new Date());
  return {
    copy: getMessages(locale).weather,
    locations: WEATHER_LOCATIONS.map(({ key }, i) => ({
      locationKey: key,
      snapshot: snapshots[i] ? forecast(snapshots[i], locale, today) : null,
    })),
  };
}
