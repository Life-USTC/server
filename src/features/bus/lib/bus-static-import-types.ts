import type { BusCalendar } from "./bus-calendar-types";
import type { BusLocale } from "./bus-timetable-types";

export type BusImportResult = {
  versionId: number;
  versionKey: string;
  campuses: number;
  routes: number;
  trips: number;
};

export type BusStaticCampus = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
};

export type BusStaticRoute = {
  id: number;
  campuses: BusStaticCampus[];
};

export type BusStaticRouteSchedule = {
  id: number;
  route: BusStaticRoute;
  table?: string;
  via?: Record<string, Record<BusLocale, string>>;
  added?: string[];
  time: Array<Array<string | null>>;
};

export type BusStaticPayload = {
  calendar?: BusCalendar;
  campuses: BusStaticCampus[];
  routes: BusStaticRoute[];
  weekday_routes: BusStaticRouteSchedule[];
  saturday_routes: BusStaticRouteSchedule[];
  sunday_routes: BusStaticRouteSchedule[];
  message?: {
    message?: string;
    url?: string;
  } | null;
};
