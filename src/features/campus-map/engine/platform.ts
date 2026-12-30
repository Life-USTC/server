import { buildComputedStopTime } from "../../bus/lib/bus-stop-time-computation";
import { type Ride, toMinute } from "./rules";

export function platformEstimate(
  ride: Pick<Ride, "arrive" | "times" | "end"> | null | undefined,
) {
  if (!ride || ride.arrive !== null) return null;
  const times = ride.times.map((time) => ({
    time,
    minutesSinceMidnight: time ? toMinute(time) : null,
  }));
  const stop = buildComputedStopTime(times, ride.end);
  return stop.isEstimated && stop.displayTime != null
    ? { value: stop.displayTime }
    : null;
}
