import { ICalCategory } from "ical-generator";
import { roomDestination } from "@/features/campus-map/room-destination";
import { roomCodeFromLocation } from "@/features/rooms/lib/room-code";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import {
  loadGeoData,
  lookupLocationGeo,
} from "@/shared/lib/location/location-utils";
import { ICAL_SITE_URL } from "./ical-event-constants";

export type GeoData = Awaited<ReturnType<typeof loadGeoData>>;
export { loadGeoData };

export function classroomMapLinks(
  locations: (string | null | undefined)[],
  label: string,
) {
  const codes = new Set(locations.map(roomCodeFromLocation));
  return [...codes].flatMap((code) =>
    code
      ? [`${label}${code}: ${ICAL_SITE_URL}${roomDestination(code).href}`]
      : [],
  );
}

export function eventTimeRange(date: Date, startTime: number, endTime: number) {
  const localDate = shanghaiDayjs(date);
  const atTime = (hhmm: number) =>
    localDate
      .hour(Math.floor(hhmm / 100))
      .minute(hhmm % 100)
      .second(0);
  return { start: atTime(startTime), end: atTime(endTime) };
}

export function toCategories(
  names: (string | null | undefined)[],
): ICalCategory[] {
  return names
    .filter((n) => n && n.trim() !== "")
    .map((n) => new ICalCategory({ name: n as string }));
}

export function buildLocationField(locationTitle: string, geoData: GeoData) {
  const geo = lookupLocationGeo(geoData, locationTitle);
  return {
    title: locationTitle,
    address: "",
    radius: 10,
    geo: geo ? { lat: geo.latitude, lon: geo.longitude } : undefined,
  };
}
