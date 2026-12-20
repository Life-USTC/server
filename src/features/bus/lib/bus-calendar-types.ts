import type { BusScheduleDayType } from "@/generated/prisma/client";
import type { BusLocale } from "./bus-timetable-types";

type Label = Record<BusLocale, string>;
export type BusPattern = BusScheduleDayType | "off";
export type BusCalendarTable = {
  title: Label;
  from: string;
  until: string;
  url: string;
  extra: boolean;
  estimatedArrival: boolean;
  boarding?: Label;
};

export type BusCalendarWindow = {
  from: string;
  until: string;
  season: "term" | "summer" | "winter";
  kind: "regular" | "holiday" | "makeup";
  sourceUrl: string;
  services: Record<string, BusPattern | "auto">;
};

export type BusCalendar = {
  schema: 1;
  key: string;
  tables: Record<string, BusCalendarTable>;
  windows: BusCalendarWindow[];
};

export type BusServiceTable = {
  title: string;
  from: string;
  until: string;
  url: string;
  extra: boolean;
  boarding: string | null;
  pattern: BusPattern;
  routeIds: number[];
};

export type BusOperatingService = {
  date: string;
  dayType: BusScheduleDayType;
  status: "scheduled" | "suspended" | "unpublished";
  season: BusCalendarWindow["season"] | null;
  kind: BusCalendarWindow["kind"] | null;
  sourceUrl: string | null;
  tables: BusServiceTable[];
};

export type BusTripInfo = {
  title: string;
  sourceUrl: string;
  extra: boolean;
  added: boolean;
  boarding: string | null;
  via: string | null;
};
