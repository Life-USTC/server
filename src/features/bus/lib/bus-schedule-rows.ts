import type { BusStaticRouteSchedule } from "./bus-static-import-types";

/** Route positions are unique across all editions in the same release and day bucket. */
export function busScheduleRows(schedules: BusStaticRouteSchedule[]) {
  const offsets = new Map<number, number>();
  return schedules.flatMap((schedule) => {
    const routeId = schedule.route.id;
    const offset = offsets.get(routeId) ?? 0;
    offsets.set(routeId, offset + schedule.time.length);
    return schedule.time.map((stopTimes, index) => ({
      routeId,
      stopTimes,
      position: offset + index,
      index,
      schedule,
    }));
  });
}
