import type { BusOperatingService, BusTripInfo } from "./bus-calendar-types";

export type BusRouteListing = {
  id: number;
  nameCn: string;
  nameEn: string | null;
  descriptionPrimary: string;
  stops: { stopOrder: number; campusId: number; campusName: string }[];
};

export type BusTripSlot = {
  position: number;
  serviceInfo?: BusTripInfo;
  stopTimes: { stopOrder: number; time: string | null; estimated?: boolean }[];
};

export type BusRouteTimetable = {
  service?: BusOperatingService;
  route: BusRouteListing;
  weekday: BusTripSlot[];
  saturday: BusTripSlot[];
  sunday: BusTripSlot[];
  alternateRoutes: BusRouteListing[];
};
