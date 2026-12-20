import { weatherText } from "@/features/weather/server/weather-presentation";
import { getWeatherSnapshot } from "@/features/weather/server/weather-service";
import {
  WEATHER_LOCATIONS,
  type WeatherSnapshot,
} from "@/features/weather/server/weather-types";
import { lockYoungSubscriptionUser } from "@/features/young/server/young-subscription-service";
import {
  Prisma,
  type PrismaClient,
  type WeatherReminder,
} from "@/generated/prisma/client";
import { weatherSnapshotResponseSchema } from "@/lib/api/schemas/weather-response-schemas";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { withUserDbContext } from "@/lib/db/prisma";
import { RUNTIME_DATABASE_POOL_CAPACITY } from "@/lib/db/runtime-pool-capacity";
import {
  formatShanghaiDate,
  formatShanghaiTime,
  nextShanghaiMidnightMs,
} from "@/lib/time/shanghai-format";
import { nextForecast } from "./weather-reminders";

type Rule = Omit<WeatherReminder, "dailyForecast">;

const minute = 60_000;
const hour = 60 * minute;
const wet = new Set(
  "阵雨 雷阵雨 雷阵雨并伴有冰雹 小雨 中雨 大雨 暴雨 大暴雨 特大暴雨 强阵雨 强雷阵雨 极端降雨 毛毛雨/细雨 雨 小雨-中雨 中雨-大雨 大雨-暴雨 暴雨-大暴雨 大暴雨-特大暴雨 冻雨 雨夹雪".split(
    " ",
  ),
);
const dry = new Set(
  "晴 多云 阴 少云 晴间多云 有风 平静 微风 和风 清风 强风/劲风 疾风 大风 烈风 风暴 狂爆风 飓风 雾 薄雾 霾 扬沙 浮尘 沙尘暴 强沙尘暴 热 冷".split(
    " ",
  ),
);

// No provider extensions cross into an owner's stored delivery. A bad cache
// entry or an unavailable campus must not prevent other recipients from running.
async function forecasts() {
  const results = await Promise.allSettled(
    WEATHER_LOCATIONS.map(async ({ key }) => {
      const snapshot = await getWeatherSnapshot(key);
      if (!snapshot || snapshot.location.key !== key) return null;
      const age = Date.now() - Date.parse(snapshot.fetchedAt);
      if (!(age >= 0 && age < CACHE_POLICIES.weather.freshSeconds * 1000))
        return null;
      return weatherSnapshotResponseSchema.parse({
        ...snapshot,
        extensions: {},
      });
    }),
  );
  return results.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
}

function forecastLine(
  { location, current, daily }: WeatherSnapshot,
  day: string,
  en: boolean,
) {
  const today = daily.find((value) => value.date === day);
  const name = en
    ? location.key === "ustc-main"
      ? "Main campus"
      : "Gaoxin"
    : location.name;
  const range = today
    ? `${today.temperatureLow}–${today.temperatureHigh}°C`
    : "";
  const temp = current.temperature == null ? "" : `${current.temperature}°C`;
  const condition =
    current.condition.text === "未知"
      ? ""
      : weatherText(current.condition, en ? "en-us" : "zh-cn");
  return [name, condition, temp, range].filter(Boolean).join(" · ");
}

async function daily(
  tx: Prisma.TransactionClient,
  row: Rule,
  all: WeatherSnapshot[],
  now: Date,
) {
  if (!row.dailyNextAt || row.dailyNextAt > now) return {};
  const next = {
    dailyNextAt: nextForecast(row.dailyTime, now),
    dailyNoticeId: null,
    dailyForecast: Prisma.DbNull,
  };
  const day = formatShanghaiDate(now);
  if (
    now.getTime() - row.dailyNextAt.getTime() >= 15 * minute ||
    formatShanghaiDate(row.dailyNextAt) !== day
  )
    return next;
  const selected = all.filter(
    (item) =>
      (row.dailyCampus === "both" || row.dailyCampus === item.location.key) &&
      (item.current.temperature != null ||
        item.daily.some((d) => d.date === day) ||
        item.hourly.length > 0),
  );
  // Leave a recent clock due for a later tick if all its campuses failed.
  if (!selected.length) return {};
  const id = crypto.randomUUID();
  const { count } = await tx.campusNotification.createMany({
    data: {
      id,
      userId: row.userId,
      kind: "weather_daily",
      title: "每日天气",
      body: selected.map((item) => forecastLine(item, day, false)).join("\n"),
      bodyEn: selected.map((item) => forecastLine(item, day, true)).join("\n"),
      href: "/catalog/weather",
      sourceId: row.dailyCampus,
      dedupeKey: `weather:daily:${day}`,
      createdAt: now,
      startsAt: row.dailyNextAt,
      expiresAt: new Date(nextShanghaiMidnightMs(now)),
    },
    skipDuplicates: true,
  });
  return count && row.dailyQQ
    ? {
        ...next,
        dailyNoticeId: id,
        dailyForecast: selected as unknown as Prisma.InputJsonValue,
      }
    : next;
}

function observation(snapshot: WeatherSnapshot | undefined, now: Date) {
  const current = snapshot?.current;
  if (!snapshot || current?.source !== "amap" || !current.observedAt)
    return null;
  const observedAt = new Date(current.observedAt);
  const age = now.getTime() - observedAt.getTime();
  if (
    !(
      age >= 0 &&
      age < hour &&
      observedAt.getTime() <= Date.parse(snapshot.fetchedAt)
    )
  )
    return null;
  const value = current.condition.text;
  return wet.has(value) || dry.has(value)
    ? { observedAt, raining: wet.has(value) }
    : null;
}

async function rain(
  tx: Prisma.TransactionClient,
  row: Rule,
  all: WeatherSnapshot[],
  now: Date,
) {
  if (!row.rainNextAt || row.rainNextAt > now) return {};
  const next = { rainNextAt: new Date(now.getTime() + 5 * minute) };
  const snapshot = all.find((item) => row.rainCampus === item.location.key);
  const sample = observation(snapshot, now);
  if (!sample || !snapshot)
    return { ...next, raining: null, rainNoticeId: null };
  const { observedAt, raining } = sample;
  if (row.observedAt && observedAt <= row.observedAt) return next;
  const state = { ...next, ...sample };
  if (
    !row.observedAt ||
    row.raining === null ||
    observedAt.getTime() - row.observedAt.getTime() >= hour
  )
    return { ...state, rainNoticeId: null };
  if (raining === row.raining) return state;
  const id = crypto.randomUUID();
  const at = formatShanghaiTime(observedAt);
  const { count } = await tx.campusNotification.createMany({
    data: {
      id,
      userId: row.userId,
      kind: raining ? "weather_rain_start" : "weather_rain_stop",
      title: "降雨提醒",
      body:
        snapshot.location.name +
        (raining ? "开始下雨，出门请带伞。" : "雨停了，可以收伞。") +
        "（高德实况 " +
        at +
        "）",
      bodyEn:
        (row.rainCampus === "ustc-main" ? "Main campus" : "Gaoxin") +
        (raining ? " · Rain has started." : " · Rain has stopped.") +
        " (AMap " +
        at +
        ")",
      href: "/catalog/weather",
      sourceId: row.rainCampus,
      dedupeKey: `weather:rain:${row.rainCampus}:${observedAt.toISOString()}`,
      createdAt: now,
      startsAt: observedAt,
      expiresAt: new Date(observedAt.getTime() + hour),
    },
    skipDuplicates: true,
  });
  return { ...state, rainNoticeId: count && row.rainQQ ? id : null };
}

async function refresh(userId: string, all: WeatherSnapshot[], now: Date) {
  return withUserDbContext(userId, async (tx) => {
    await lockYoungSubscriptionUser(tx, userId);
    const where = { userId };
    const row = await tx.weatherReminder.findUnique({
      where,
      omit: { dailyForecast: true },
    });
    if (!row) return;
    const data = {
      ...(await daily(tx, row, all, now)),
      ...(await rain(tx, row, all, now)),
    };
    if (!Object.keys(data).length) return;
    await tx.weatherReminder.update({ where, data, select: { userId: true } });
    await tx.campusNotification.deleteMany({
      where: {
        userId,
        kind: {
          in: ["weather_daily", "weather_rain_start", "weather_rain_stop"],
        },
        expiresAt: { lte: now },
      },
    });
  });
}

// Discover IDs only, share one forecast batch, then recheck the latest settings
// under each owner's lock. Network calls never hold a user transaction open.
export async function runWeatherReminderCron(client: PrismaClient) {
  const cutoff = new Date();
  let after: string | null = null;
  let all: WeatherSnapshot[] | undefined;
  let processed = 0;
  while (true) {
    const users: { id: string }[] = await client.$queryRaw`
      SELECT id FROM public.list_due_weather_recipients(${after},100,${cutoff}::timestamp)
    `;
    if (!users.length) return { processed };
    all ??= await forecasts();
    const batch = all;
    for (let i = 0; i < users.length; i += RUNTIME_DATABASE_POOL_CAPACITY) {
      const results = await Promise.allSettled(
        users
          .slice(i, i + RUNTIME_DATABASE_POOL_CAPACITY)
          .map((user) => refresh(user.id, batch, new Date())),
      );
      for (const result of results)
        if (result.status === "rejected") throw result.reason;
    }
    processed += users.length;
    after = users[users.length - 1].id;
  }
}
