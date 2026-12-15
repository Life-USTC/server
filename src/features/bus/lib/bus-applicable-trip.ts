import type { BusComputedStopTime } from "./bus-stop-time-computation";
import { buildComputedStopTime } from "./bus-stop-time-computation";
import type {
  BusRouteStopSummary,
  BusRouteSummary,
  BusTripSummary,
} from "./bus-types";

export type BusApplicableTrip = {
  trip: BusTripSummary;
  route: BusRouteSummary;
  stopTimes: BusComputedStopTime[];
  startStop: BusRouteStopSummary;
  endStop: BusRouteStopSummary;
  startTime: BusComputedStopTime;
  endTime: BusComputedStopTime;
  status: "upcoming" | "departed" | null;
  minutesUntilDeparture: number | null;
};

export function buildApplicableBusTrip(input: {
  endIndex: number;
  endStop: BusRouteStopSummary;
  elapsedMinutes: number | null;
  route: BusRouteSummary;
  startIndex: number;
  startStop: BusRouteStopSummary;
  trip: BusTripSummary;
}): BusApplicableTrip {
  const stopTimes = input.trip.stopTimes.map((_, index) =>
    buildComputedStopTime(input.trip.stopTimes, index),
  );
  const startTime = stopTimes[input.startIndex];
  const endTime = stopTimes[input.endIndex];
  const remaining =
    startTime.displayMinutes == null || input.elapsedMinutes === null
      ? null
      : startTime.displayMinutes - input.elapsedMinutes;
  const status =
    remaining === null ? null : remaining < 0 ? "departed" : "upcoming";

  return {
    trip: input.trip,
    route: input.route,
    stopTimes,
    startStop: input.startStop,
    endStop: input.endStop,
    startTime,
    endTime,
    status,
    minutesUntilDeparture:
      remaining === null
        ? null
        : remaining < 0
          ? Math.floor(remaining)
          : Math.ceil(remaining),
  };
}
