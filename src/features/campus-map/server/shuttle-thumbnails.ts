import services from "../data/services.json";
import { destination } from "./locations";

function thumbnail([name, key]: unknown[]) {
  const place = typeof key === "string" ? destination(key) : null;
  return place?.site && place.tile
    ? { name: String(name), site: place.site, tile: place.tile }
    : null;
}

// Only send the small set of stop coordinates, not the atlas or timetable.
export function shuttleThumbnails(
  tables: Record<string, { url: string }> = {},
) {
  return {
    stops: Object.fromEntries(
      Object.entries(services.stopInfo).map(([id, variants]) => [
        id,
        Object.fromEntries(
          Object.entries(variants).map(([key, point]) => [
            tables[key]?.url ?? key,
            thumbnail(point),
          ]),
        ),
      ]),
    ),
    directions: Object.fromEntries(
      Object.entries(services.directionStops).map(([key, point]) => [
        key,
        thumbnail(point),
      ]),
    ),
  };
}
export type ShuttleThumbnails = ReturnType<typeof shuttleThumbnails>;
