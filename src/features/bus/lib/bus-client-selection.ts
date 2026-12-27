import type { BusTimetableSnapshot } from "./bus-types";

type BusSelectionData = Pick<
  BusTimetableSnapshot["data"],
  "campuses" | "routes" | "journeyStopIds"
>;

export function busJourney(
  data: BusSelectionData,
  from?: number | null,
  to?: number | null,
) {
  if (from == null || to == null || from === to) return null;
  if (
    !data.campuses.some(({ id }) => id === from) ||
    !data.campuses.some(({ id }) => id === to)
  )
    return null;

  const available = data.journeyStopIds
    ? data.journeyStopIds.some((stops) => {
        const origin = stops.indexOf(from);
        return origin >= 0 && origin < stops.indexOf(to);
      })
    : data.routes.some(({ stops }) => {
        const start = stops.find((stop) => stop.campus.id === from);
        const end = stops.find((stop) => stop.campus.id === to);
        return start && end && start.stopOrder < end.stopOrder;
      });
  return available ? { startCampusId: from, endCampusId: to } : null;
}
