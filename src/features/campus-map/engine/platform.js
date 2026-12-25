import { buildComputedStopTime } from "../../bus/lib/bus-stop-time-computation.ts";
import { toMinute } from "./rules.js";
export function platformEstimate(ride) {
  if (!ride || ride.arrive !== null) return null;
  const times = ride.times.map((time) => ({
    time,
    minutesSinceMidnight: time ? toMinute(time) : null,
  }));
  const stop = buildComputedStopTime(times, ride.end);
  return stop.isEstimated ? { value: stop.displayTime } : null;
}
