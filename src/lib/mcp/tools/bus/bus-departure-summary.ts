import type { getNextBusDepartures } from "@/features/bus/server/bus-service";
import type { AppLocale } from "@/i18n/config";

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
) {
  return {
    ...result,
    departures:
      mode === "full"
        ? result.departures
        : result.departures.map(compactDeparture),
    nextAvailableDeparture:
      mode === "default" && result.nextAvailableDeparture
        ? compactDeparture(result.nextAvailableDeparture)
        : result.nextAvailableDeparture,
    hint:
      locale === "zh-cn"
        ? "班次随日期变动。请用 departureAtMs 换算时区，查询另一天时重新传 atTime。"
        : "Service varies by date. Convert departureAtMs for the display timezone and query again with atTime for a different day.",
  };
}
