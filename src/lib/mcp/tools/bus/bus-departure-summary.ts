import type { getNextBusDepartures } from "@/features/bus/server/bus-service";
import type { AppLocale } from "@/i18n/config";
import { APP_TIME_ZONE, parseDateInput } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";

type NextBusDeparturesResult = NonNullable<
  Awaited<ReturnType<typeof getNextBusDepartures>>
>;

type Departure = NextBusDeparturesResult["departures"][number];

function departureWithTime(
  departure: Departure,
  serviceDate: string,
  mode: "default" | "full",
) {
  const departureAtMs =
    parseDateInput(`${serviceDate}T${departure.departureTime}`)?.getTime() ??
    null;
  const arrival = parseDateInput(`${serviceDate}T${departure.arrivalTime}`);
  const arrivalAtMs = arrival?.getTime() ?? null;
  const timing = {
    serviceDate,
    departureAtMs,
    arrivalAtMs:
      arrivalAtMs !== null &&
      departureAtMs !== null &&
      arrivalAtMs < departureAtMs
        ? shanghaiDayjs(arrivalAtMs).add(1, "day").valueOf()
        : arrivalAtMs,
  };
  if (mode === "full") return { ...departure, ...timing };
  const {
    originCampus: _originCampus,
    destinationCampus: _destinationCampus,
    ...compact
  } = departure;
  return { ...compact, ...timing };
}

export function formatNextBusDepartures(
  result: NextBusDeparturesResult,
  locale: AppLocale,
  mode: "default" | "full",
) {
  const { nextAvailableServiceDate, ...response } = result;
  const serviceDate = shanghaiDayjs(result.atTime).format("YYYY-MM-DD");
  return {
    ...response,
    timeZone: APP_TIME_ZONE,
    departures: result.departures.map((departure) =>
      departureWithTime(departure, serviceDate, mode),
    ),
    nextAvailableDeparture:
      result.nextAvailableDeparture && nextAvailableServiceDate
        ? departureWithTime(
            result.nextAvailableDeparture,
            nextAvailableServiceDate,
            mode,
          )
        : null,
    hint:
      locale === "zh-cn"
        ? "班次随日期变动。请用 departureAtMs 换算时区，查询另一天时重新传 atTime。"
        : "Service varies by date. Convert departureAtMs for the display timezone and query again with atTime for a different day.",
  };
}
