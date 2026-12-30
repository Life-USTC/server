import { busJourneyHref } from "@/features/bus/lib/bus-journey-url";
import { getHomeDepartures } from "@/features/bus/server/bus-service";
import { listPublicationHeadlines } from "@/features/publications/server/publication-public-read-service";
import { nextWeatherHours } from "@/features/weather/server/forecast-window";
import { readWeatherCache } from "@/features/weather/server/weather-cache";
import { weatherText } from "@/features/weather/server/weather-presentation";
import {
  WEATHER_LOCATIONS,
  type WeatherLocationKey,
} from "@/features/weather/server/weather-types";
import {
  HOME_BUS_DEPARTURE_LIMIT,
  HOME_LIST_LIMIT,
  HOME_WEATHER_HOURLY_LIMIT,
} from "@/features/workspace/lib/anonymous-home-layout";
import { youngDateRange } from "@/features/young/lib/young-event-display";
import { readYoungHomeActivities } from "@/features/young/server/young-home-activities";
import type { AppLocale } from "@/i18n/config";
import { getMessages } from "@/i18n/messages.server";
import { logAppEvent } from "@/lib/log/app-logger";
import { getCloudflareRuntimeTaskScheduler } from "@/lib/ports/runtime";
import type { getAnonymousHomePageCopy } from "@/lib/shell/page-copy";
import { formatCampusDate } from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import { campusDayHeading, campusRange } from "@/shared/lib/campus-range";
import { formatMessage } from "@/shared/lib/format-message";
import { formatSmartDate } from "@/shared/lib/smart-date-format";

/**
 * `/` is the one home for every visitor and is admitted to shared HTML caching
 * (`STATIC_PUBLIC_PATHS` in `src/lib/cloudflare/public-ssr-gateway.ts`). The
 * server render must therefore depend on neither the viewer nor the clock, so
 * only the editorial sections live here: notices, and the activities for the
 * current Shanghai day. The shuttle board and weather change by the minute and
 * are read by the client from `HOME_CAMPUS_NOW_PATH` instead, which is what
 * lets the board keep the real minutes-until-departure that
 * `rendering-and-cache.cacheable-public-pages-11` requires of bus surfaces
 * while the rest of the page is served from cache.
 *
 * These reads are still on the critical path of a cache miss, so they must
 * stay cheap.
 *
 * The sections are read in parallel and each is isolated behind the budget. A
 * read that throws or overruns resolves to `null`, that section renders its
 * "unavailable" copy, and the rest of the page is unaffected — so no single
 * upstream can blank or stall the landing page.
 *
 * Every section here reads PostgreSQL, KV or a process cache and nothing else.
 * In particular weather is deliberately cache-only: `getWeatherSnapshot` would
 * fall through to AMap/Open-Meteo on a stale entry and then write back to the
 * cache and the history table, which is cron work, not landing-page work. The
 * 20- and 30-minute weather crons keep the entry warm within its one-hour
 * expiry; a genuinely cold entry degrades to the unavailable card instead of
 * putting a provider round trip in front of every anonymous visitor.
 */
const SECTION_BUDGET_MS = 1_500;

/**
 * Desktop reads these sections on a canvas twice the width of a phone, so the
 * page fetches the longer list and the component's breakpoint decides how much
 * of it is shown (`src/features/workspace/lib/anonymous-home-layout.ts`).
 * Activities classify actual Shanghai dates before separate bounded reads, so
 * neither ongoing nor future long ranges crowd out a concrete new start. Each
 * group uses the same compact/wide row limits.
 */
const NOTICE_LIMIT = HOME_LIST_LIMIT;
const ACTIVITY_LIMIT = HOME_LIST_LIMIT;
const BUS_DEPARTURE_LIMIT = HOME_BUS_DEPARTURE_LIMIT;

export type HomeWeatherHour = {
  key: string;
  label: string;
  temperature: string;
};

export type HomeWeatherTile = {
  locationKey: WeatherLocationKey;
  temperature: string | null;
  condition: string;
  /** Today's high/low, already formatted; `null` when the day is missing. */
  rangeLabel: string | null;
  hourly: HomeWeatherHour[];
};

export type HomeBusDeparture = {
  href: string;
  key: string;
  destination: string;
  departureTime: string;
  relativeLabel: string;
};

export type HomeBusBoard = {
  originId: number;
  departures: HomeBusDeparture[];
  emptyNote: string;
  originNote: string;
};

export type HomeListItem = {
  key: string;
  href: string;
  title: string;
  meta: string | null;
  dateLabel: string | null;
  dayHeading?: string;
  exactDate?: string;
};

export type HomeActivityItem = HomeListItem & { crossDay: boolean };

/**
 * `null` means the section could not be read and renders as unavailable; an
 * empty list means it was read successfully and has nothing to show. The
 * component tells those apart, so a down upstream never looks like quiet news.
 */
export type AnonymousHomeInformation = {
  activities: HomeActivityItem[] | null;
  notices: HomeListItem[] | null;
};

/** Clock-driven half of the home page, read by the client on every visit. */
export type HomeCampusNow = {
  bus: (HomeBusBoard & { additional: HomeBusBoard[] }) | null;
  weather: HomeWeatherTile[] | null;
};

class HomeSectionBudgetError extends Error {
  constructor() {
    super("home section exceeded its budget");
    this.name = "TimeoutError";
  }
}

function isHomeSectionBudgetError(
  error: unknown,
): error is HomeSectionBudgetError {
  try {
    return error instanceof HomeSectionBudgetError;
  } catch {
    // A hostile or revoked Proxy must not replace the section fallback.
    return false;
  }
}

function withBudget<T>(work: Promise<T>, budgetMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, budgetMs);
  }).then(() => {
    // Racing the deadline leaves the query running. Keep its client alive
    // without making the response wait for the request's final disconnect.
    getCloudflareRuntimeTaskScheduler()?.(work.catch(() => undefined));
    throw new HomeSectionBudgetError();
  });
  return Promise.race([work, budget]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function readSection<T>(
  section: string,
  requestId: string | undefined,
  read: () => Promise<T>,
  budgetMs = SECTION_BUDGET_MS,
): Promise<T | null> {
  try {
    return await withBudget(read(), budgetMs);
  } catch (error) {
    logAppEvent(
      "warn",
      "home.section.degraded",
      {
        event: "home.section.degraded",
        requestId,
        section,
        reason: isHomeSectionBudgetError(error)
          ? "budget_exceeded"
          : "exception",
      },
      error,
    );
    return null;
  }
}

function formatDegrees(value: number | null | undefined): string | null {
  return value == null ? null : `${Math.round(value)}°`;
}

/**
 * The cached snapshot already carries today's range and the hourly trend, so
 * the wide layout gets more weather out of the same KV read rather than a
 * second one.
 */
async function readWeather(
  locale: AppLocale,
  copy: ReturnType<typeof getAnonymousHomePageCopy>,
): Promise<HomeWeatherTile[]> {
  const campusNow = copy.homepage.information.campusNow;
  const now = new Date();
  const todayKey = formatShanghaiDate(now);
  const tiles = await Promise.all(
    WEATHER_LOCATIONS.map(async (location) => {
      const snapshot = await readWeatherCache(location.key);
      if (!snapshot) return null;
      const today = snapshot.daily.find((day) => day.date === todayKey);
      const high = formatDegrees(today?.temperatureHigh);
      const low = formatDegrees(today?.temperatureLow);
      return {
        condition: weatherText(snapshot.current.condition, locale),
        hourly: nextWeatherHours(
          snapshot.hourly,
          now.getTime(),
          HOME_WEATHER_HOURLY_LIMIT,
        ).flatMap((hour) => {
          const temperature = formatDegrees(hour.temperature);
          if (!temperature) return [];
          return [
            {
              key: hour.at,
              label: formatShanghaiTime(new Date(hour.at)),
              temperature,
            },
          ];
        }),
        locationKey: location.key,
        rangeLabel:
          high && low
            ? formatMessage(campusNow.weatherRange, { high, low })
            : null,
        temperature: formatDegrees(snapshot.current.temperature),
      } satisfies HomeWeatherTile;
    }),
  );
  return tiles.filter((tile): tile is HomeWeatherTile => tile != null);
}

async function readBus(
  locale: AppLocale,
  copy: ReturnType<typeof getAnonymousHomePageCopy>,
  origins: number[],
): Promise<HomeCampusNow["bus"]> {
  const atTime = shanghaiDayjs().toISOString();
  const boards = await getHomeDepartures({
    origins,
    atTime,
    limit: BUS_DEPARTURE_LIMIT,
    locale,
  });
  if (!boards) return null;

  const campusNow = copy.homepage.information.campusNow;
  const [first, ...additional] = boards.map((board) => {
    const originCampus = board.originCampus.namePrimary;
    return {
      originId: board.originCampus.id,
      departures: board.departures.flatMap((departure) => {
        const destination = departure.destinationCampus?.namePrimary;
        if (
          !departure.destinationCampus ||
          !destination ||
          !departure.departureTime
        )
          return [];
        const minutes = departure.minutesUntilDeparture;
        const hours = minutes == null ? 0 : Math.floor(minutes / 60);
        const remainder = minutes == null ? 0 : minutes % 60;
        return [
          {
            href: busJourneyHref(
              board.originCampus.id,
              departure.destinationCampus.id,
            ),
            departureTime: departure.departureTime,
            destination,
            // One trip can be the soonest departure for several campuses it
            // calls at, so the trip id alone is not unique across the board.
            key: `${departure.tripId}-${departure.destinationCampus?.id}`,
            relativeLabel:
              minutes == null || minutes > 60
                ? ""
                : minutes <= 0
                  ? campusNow.busDepartingNow
                  : hours > 0
                    ? formatMessage(
                        remainder
                          ? campusNow.busHoursMinutes
                          : campusNow.busHours,
                        { hours, minutes: remainder },
                      )
                    : formatMessage(campusNow.busMinutes, { minutes }),
          },
        ];
      }),
      emptyNote: formatMessage(campusNow.busEmpty, { campus: originCampus }),
      originNote: formatMessage(campusNow.busServiceDay, {
        date: campusDayHeading(atTime, atTime, locale),
        campus: originCampus,
      }),
    };
  });
  return { ...first, additional };
}

async function readNotices(locale: AppLocale): Promise<HomeListItem[]> {
  const data = await listPublicationHeadlines(NOTICE_LIMIT);
  const reference = new Date();
  return data.map((item) => ({
    exactDate: item.revision.publishedAt
      ? formatCampusDate(item.revision.publishedAt, "", locale, {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : undefined,
    dateLabel: item.revision.publishedAt
      ? formatSmartDate(item.revision.publishedAt, reference, locale)
      : null,
    href: `/news/${item.id}`,
    key: item.id,
    meta: item.source.name,
    title: item.revision.title,
  }));
}

async function readActivities(locale: AppLocale): Promise<HomeActivityItem[]> {
  // The shared home representation lasts until Shanghai midnight, so classify
  // by the day boundary, never by one visitor's request time.
  const today = shanghaiDayjs().startOf("day");
  const copy = getMessages(locale).youngEvents;
  const events = await readYoungHomeActivities(today.toDate(), ACTIVITY_LIMIT);
  const reference = today.toISOString();
  return events.map((event) => {
    const start = shanghaiDayjs(event.startAt);
    const end = event.endAt ? shanghaiDayjs(event.endAt) : null;
    const exactDate =
      youngDateRange(event.startAt, event.endAt, copy, locale) ?? undefined;
    let dateLabel = exactDate;
    if (!event.crossDay)
      dateLabel =
        start.format("HH:mm") + (end ? "–" + end.format("HH:mm") : "");
    else if (end && event.endAt) {
      if (
        start.isBefore(today, "day") &&
        end.diff(start, "day") >= 7 &&
        end.isAfter(today, "day")
      ) {
        const date = formatCampusDate(event.endAt, "", locale, {
          year: end.year() === today.year() ? undefined : "numeric",
          month: "short",
          day: "numeric",
        });
        dateLabel = locale === "zh-cn" ? date + "结束" : "Ends " + date;
      } else
        dateLabel = campusRange(event.startAt, event.endAt, locale, reference);
    }
    return {
      dayHeading: event.crossDay
        ? undefined
        : campusDayHeading(event.startAt, reference, locale),
      exactDate,
      dateLabel: dateLabel ?? null,
      href: `/catalog/young-events/${event.youngId}`,
      key: event.youngId,
      meta: event.location ?? event.organizingUnit,
      crossDay: event.crossDay,
      title: event.name,
    };
  });
}

export async function loadAnonymousHomeInformation(input: {
  locale: AppLocale;
  requestId: string | undefined;
}): Promise<AnonymousHomeInformation> {
  const { locale, requestId } = input;
  const [notices, activities] = await Promise.all([
    readSection("notices", requestId, () => readNotices(locale)),
    readSection("activities", requestId, () => readActivities(locale)),
  ]);

  return { activities, notices };
}

export async function loadHomeCampusNow(input: {
  copy: ReturnType<typeof getAnonymousHomePageCopy>;
  locale: AppLocale;
  requestId: string | undefined;
  section?: "bus" | "weather";
  origins?: number[];
}): Promise<HomeCampusNow> {
  const { copy, locale, requestId } = input;
  const [weather, bus] = await Promise.all([
    input.section === "bus"
      ? null
      : readSection("weather", requestId, () => readWeather(locale, copy)),
    input.section === "weather"
      ? null
      : readSection("bus", requestId, () =>
          readBus(locale, copy, input.origins ?? []),
        ),
  ]);

  return { bus, weather };
}

/** A retry must not repeat unrelated homepage reads. */
export async function loadHomeNotices(input: {
  locale: AppLocale;
  requestId: string | undefined;
}) {
  return {
    notices: await readSection("notices", input.requestId, () =>
      readNotices(input.locale),
    ),
  };
}

export async function loadHomeActivities(input: {
  locale: AppLocale;
  requestId: string | undefined;
}) {
  return {
    activities: await readSection("activities", input.requestId, () =>
      readActivities(input.locale),
    ),
  };
}
