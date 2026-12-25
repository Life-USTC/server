import { resolveBusService } from "@/features/bus/server/bus-operating-calendar";
import { getPublishedBusRelease } from "@/features/bus/server/bus-release";

// Compress repeated civil days without inferring service from weekdays. Holiday
// overrides, suspension and additional tables belong to the published calendar.
export async function mapTransit() {
  const release = await getPublishedBusRelease("zh-cn");
  const { index } = release;
  if (!index) throw new Error("Published bus calendar has no service index");
  const { calendar, tableByTrip } = index;
  const patterns: string[][] = [];
  const dates: Record<string, [number, string, string]> = {};
  for (const period of calendar.windows) {
    const days = new Map<number, number>();
    for (
      let ms = Date.parse(period.from);
      ms <= Date.parse(period.until);
      ms += 86400000
    ) {
      const date = new Date(ms);
      const key = date.toISOString().slice(0, 10);
      // Within a single published window the service has three weekday buckets.
      const bucket = [0, 6].includes(date.getUTCDay()) ? date.getUTCDay() : 1;
      let pattern = days.get(bucket);
      if (pattern === undefined) {
        const { trips } = resolveBusService(release, key, { dated: true });
        pattern = patterns.push(trips.map((t) => String(t.id))) - 1;
        days.set(bucket, pattern);
      }
      dates[key] = [pattern, period.season, period.kind];
    }
  }
  return {
    dates,
    patterns,
    key: calendar.key,
    routes: Object.fromEntries(
      release.routes.map((r) => [r.id, r.stops.map((s) => s.campus.id)]),
    ),
    trips: Object.fromEntries(
      release.trips.map((t) => [
        t.id,
        {
          route: t.routeId,
          times: t.stopTimes.map((s) => s.time),
          table: tableByTrip[t.id],
        },
      ]),
    ),
    meta: Object.fromEntries(
      Object.entries(calendar.tables).map(([id, t]) => [
        id,
        {
          name: t.title["zh-cn"],
          url: t.url,
          from: t.from,
          until: t.until,
          extra: t.extra,
          estimated: t.estimatedArrival,
          boarding: t.boarding?.["zh-cn"] ?? null,
        },
      ]),
    ),
  };
}
