import type { getNextBusDepartures } from "@/features/bus/server/bus-service";
import type { AppLocale } from "@/i18n/config";
import { shuttleStopHint } from "./bus-timetable-summary";

type NextBusDeparturesResult = NonNullable<
  Awaited<ReturnType<typeof getNextBusDepartures>>
>;

type Departure = NextBusDeparturesResult["departures"][number];

function compactDeparture(departure: Departure) {
  const {
    originCampus: _originCampus,
    destinationCampus: _destinationCampus,
    ...compact
  } = departure;
  return compact;
}

export function formatNextBusDepartures(
  result: NextBusDeparturesResult,
  locale: AppLocale,
  mode: "default" | "full",
  versionKey?: string,
) {
  // The next timetable may introduce a stop absent from the top-level pair.
  const hasBothStops = Boolean(result.originCampus && result.destinationCampus);
  return {
    ...result,
    departures:
      mode === "full"
        ? result.departures
        : result.departures.map(compactDeparture),
    nextAvailableDeparture:
      mode === "default" && hasBothStops && result.nextAvailableDeparture
        ? compactDeparture(result.nextAvailableDeparture)
        : result.nextAvailableDeparture,
    hint:
      !hasBothStops && !result.nextAvailableDeparture
        ? shuttleStopHint(locale, versionKey)
        : locale === "zh-cn"
          ? "班次随日期变动，查询另一天时请重新传 atTime。"
          : "Service varies by date. Query again with atTime for a different day.",
  };
}
