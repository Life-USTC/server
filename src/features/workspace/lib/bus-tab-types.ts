import type { BusTimetableSnapshot } from "@/features/bus/lib/bus-timetable-types";
import type { getPublicBusPageCopy } from "@/lib/shell/page-copy";

export type WorkspaceBusData = Pick<
  BusTimetableSnapshot["data"],
  | "availableVersions"
  | "campuses"
  | "fetchedAt"
  | "journeyStopIds"
  | "notice"
  | "preferences"
  | "routes"
  | "service"
  | "trips"
  | "version"
>;

export type WorkspaceBusCopy = ReturnType<typeof getPublicBusPageCopy>["bus"];

export type BusSelection = {
  startCampusId: number | null;
  endCampusId: number | null;
  showDepartedTrips: boolean;
};
