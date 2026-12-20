import {
  fetchRequiredLifeUstcStaticJson,
  getLifeUstcStaticUrl,
} from "@/lib/static-assets";
import { parseBusCalendar } from "../server/bus-calendar-validation";

const BUS_DATA_FILE = "bus_calendar_v1.json";

export function getBusDataUrl() {
  return getLifeUstcStaticUrl(BUS_DATA_FILE);
}

export async function loadBusStaticPayload() {
  return parseBusCalendar(
    await fetchRequiredLifeUstcStaticJson<unknown>(BUS_DATA_FILE),
  );
}
