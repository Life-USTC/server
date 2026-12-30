/**
 * Fill missing stop times by averaging the nearest known minutes before and
 * after the stop within a nondecreasing same-day interval. One-sided and
 * midnight-crossing gaps remain unknown. Exact times stay exact; valid gaps are marked
 * estimated for display.
 */
import { formatMinutesAsTime } from "./bus-route-slots";
import type { BusTripStopTime } from "./bus-types";

type StopTimeInput = Pick<
  BusTripStopTime,
  "time" | "minutesSinceMidnight" | "estimated"
>;
type StopTimeDisplay = {
  displayTime: string | null;
  displayMinutes: number | null;
  isEstimated: boolean;
};

export type BusComputedStopTime = BusTripStopTime & StopTimeDisplay;

function estimateStopMinutes(
  stopTimes: readonly StopTimeInput[],
  stopIndex: number,
): { minutes: number | null; isEstimated: boolean } {
  const exact = stopTimes[stopIndex]?.minutesSinceMidnight ?? null;
  if (exact != null)
    return {
      minutes: exact,
      isEstimated: stopTimes[stopIndex].estimated === true,
    };

  let previous: number | null = null;
  for (let index = stopIndex - 1; index >= 0; index -= 1) {
    const minutes = stopTimes[index]?.minutesSinceMidnight ?? null;
    if (minutes != null) {
      previous = minutes;
      break;
    }
  }

  let next: number | null = null;
  for (let index = stopIndex + 1; index < stopTimes.length; index += 1) {
    const minutes = stopTimes[index]?.minutesSinceMidnight ?? null;
    if (minutes != null) {
      next = minutes;
      break;
    }
  }

  if (previous != null && next != null && previous <= next) {
    return { minutes: Math.round((previous + next) / 2), isEstimated: true };
  }

  return { minutes: null, isEstimated: false };
}

export function buildComputedStopTime<Stop extends StopTimeInput>(
  stopTimes: readonly Stop[],
  stopIndex: number,
): Stop & StopTimeDisplay {
  const stopTime = stopTimes[stopIndex];
  const estimated = estimateStopMinutes(stopTimes, stopIndex);
  const displayMinutes = estimated.minutes;
  const displayTime =
    stopTime?.time ??
    (displayMinutes != null ? formatMinutesAsTime(displayMinutes) : null);

  return {
    ...stopTime,
    displayTime,
    displayMinutes,
    isEstimated: estimated.isEstimated,
  };
}
