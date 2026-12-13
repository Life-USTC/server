import type { AppLocale } from "@/i18n/config";
import type { WeatherCondition } from "./weather-types";

// Providers supply free text. Keep unfamiliar wording intact and leave all
// machine-readable snapshots in the original language.
const english: Record<string, string> = {
  未知: "Unknown",
  晴: "Clear",
  主要晴朗: "Mostly clear",
  少云: "Mostly clear",
  晴间多云: "Partly cloudy",
  多云: "Cloudy",
  阴: "Overcast",
  雾: "Fog",
  雾凇: "Rime fog",
  轻雾: "Mist",
  浓雾: "Dense fog",
  霾: "Haze",
  扬沙: "Blowing sand",
  浮尘: "Dust",
  沙尘暴: "Sandstorm",
  强沙尘暴: "Severe sandstorm",
  雨: "Rain",
  小雨: "Light rain",
  中雨: "Moderate rain",
  大雨: "Heavy rain",
  暴雨: "Rainstorm",
  大暴雨: "Heavy rainstorm",
  特大暴雨: "Severe rainstorm",
  小雨转中雨: "Light then moderate rain",
  小雨到中雨: "Light to moderate rain",
  中雨到大雨: "Moderate to heavy rain",
  大雨到暴雨: "Heavy rain to storms",
  毛毛雨: "Drizzle",
  细雨: "Drizzle",
  冻毛毛雨: "Freezing drizzle",
  强冻毛毛雨: "Heavy freezing drizzle",
  冻雨: "Freezing rain",
  强冻雨: "Heavy freezing rain",
  小阵雨: "Light showers",
  阵雨: "Showers",
  强阵雨: "Heavy showers",
  雷雨: "Thunderstorms",
  雷阵雨: "Thundershowers",
  强雷雨: "Heavy thunderstorms",
  强雷阵雨: "Heavy thundershowers",
  雷雨伴冰雹: "Thunderstorms with hail",
  雷阵雨伴有冰雹: "Thundershowers with hail",
  冰雹: "Hail",
  雨夹雪: "Sleet",
  雪: "Snow",
  小雪: "Light snow",
  中雪: "Moderate snow",
  大雪: "Heavy snow",
  暴雪: "Snowstorm",
  米雪: "Snow grains",
  小阵雪: "Light snow showers",
  阵雪: "Snow showers",
  强阵雪: "Heavy snow showers",
};

const directions: Record<string, string> = {
  北: "N",
  东北: "NE",
  东: "E",
  东南: "SE",
  南: "S",
  西南: "SW",
  西: "W",
  西北: "NW",
  无风向: "Variable",
  旋转不定: "Variable",
  无持续风向: "Variable",
};

export function weatherText(condition: WeatherCondition, locale: AppLocale) {
  if (locale !== "en-us") return condition.text;
  switch (condition.icon) {
    case "wmo-2":
      return "Partly cloudy";
    case "wmo-51":
      return "Light drizzle";
    case "wmo-53":
      return "Drizzle";
    case "wmo-55":
      return "Heavy drizzle";
    case "wmo-99":
      return "Heavy thunderstorms with hail";
  }
  return Object.hasOwn(english, condition.text)
    ? english[condition.text]
    : condition.text;
}

export function windDirection(value: string, locale: AppLocale) {
  return locale === "en-us" && Object.hasOwn(directions, value)
    ? directions[value]
    : value;
}
