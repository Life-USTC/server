import type { BusTimetableData } from "@/features/bus/lib/bus-timetable-types";
import type { getPublicBusPageCopy } from "@/lib/shell/page-copy";

export type WorkspaceBusData = Pick<
  BusTimetableData,
  | "campuses"
  | "fetchedAt"
  | "notice"
  | "preferences"
  | "routes"
  | "trips"
  | "version"
>;

export type WorkspaceBusCopy = ReturnType<typeof getPublicBusPageCopy>["bus"];

export type BusSelection = {
  startCampusId: number | null;
  endCampusId: number | null;
  dayType: "weekday" | "saturday" | "sunday";
  showDepartedTrips: boolean;
};
