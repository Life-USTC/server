import type {
  BusCampusSummary,
  BusTripStatus,
} from "@/features/bus/lib/bus-timetable-types";
import type { BusScheduleDayType } from "@/generated/prisma/client";

import type { BusOperatingService, BusTripInfo } from "./bus-calendar-types";

export type UndatedBusDeparture = {
  serviceInfo?: BusTripInfo;
  tripId: number;
  routeId: number;
  route: {
    id: number;
    nameCn: string;
    nameEn: string | null;
    descriptionPrimary: string;
    descriptionSecondary: string | null;
  };
  originCampus: BusCampusSummary | null;
  destinationCampus: BusCampusSummary | null;
  departureTime: string | null;
  arrivalTime: string | null;
  departureEstimated: boolean;
  arrivalEstimated: boolean;
  minutesUntilDeparture: number | null;
  dayType: BusScheduleDayType;
  status: BusTripStatus;
};

export type BusNextDeparture = UndatedBusDeparture & {
  serviceDate: string;
  departureAtMs: number | null;
  arrivalAtMs: number | null;
};

export type BusNextDeparturesResult = {
  service?: BusOperatingService;
  nextService?: BusOperatingService;
  originCampus: BusCampusSummary | null;
  destinationCampus: BusCampusSummary | null;
  atTime: string;
  timeZone: string;
  dayType: "weekday" | "saturday" | "sunday";
  totalRoutes: number;
  departures: BusNextDeparture[];
  nextAvailableDeparture: BusNextDeparture | null;
  message: string | null;
};
