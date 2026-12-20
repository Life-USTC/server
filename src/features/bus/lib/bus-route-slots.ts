import type { BusTripSlot, BusTripSummary } from "./bus-types";

export function formatMinutesAsTime(minutes: number) {
  const hour = Math.floor(minutes / 60)
    .toString()
    .padStart(2, "0");
  const minute = (minutes % 60).toString().padStart(2, "0");
  return `${hour}:${minute}`;
}

export function busTripsToSlots(trips: BusTripSummary[]): BusTripSlot[] {
  return trips.map((trip) => ({
    position: trip.position,
    ...(trip.serviceInfo && { serviceInfo: trip.serviceInfo }),
    stopTimes: trip.stopTimes.map(({ stopOrder, time, estimated }) => ({
      stopOrder,
      time,
      ...(estimated && { estimated }),
    })),
  }));
}
