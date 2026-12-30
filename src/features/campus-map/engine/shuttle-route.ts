import {
  type Bounds,
  bounds,
  type CampusFeature,
  type CampusSource,
  combine,
  origin,
} from "@life-ustc/campus-map";
import { campusForStop, type Ride, rideStop } from "./rules";
import schedule, { type ShuttlePath } from "./services";

type ShuttleFeature = CampusFeature & {
  boardingArea?: boolean;
  dropOnly?: boolean;
};
export type ShuttleCampuses = Record<
  string,
  Pick<CampusSource<ShuttleFeature>, "center" | "border" | "features">
>;

const resolved = new WeakMap<ShuttlePath, ShuttlePath>();
export function journeyLeg(
  { route, table }: Pick<Ride, "route" | "table">,
  i: number,
) {
  const key = route[i] + "-" + route[i + 1];
  const leg =
    schedule.pathExceptions?.[table]?.[key] || schedule.shuttlePaths[key];
  if (!leg) return;
  if (!resolved.has(leg)) {
    const start = leg.leave ? schedule.accessPaths[leg.leave] || [] : [],
      end = leg.enter ? schedule.accessPaths[leg.enter] || [] : [];
    resolved.set(leg, {
      ...leg,
      points: [...start.slice(0, -1), ...leg.points, ...end.slice(1)],
    });
  }
  return resolved.get(leg);
}

// A campus centroid is an area reference only. A building used as a landmark
// must not be presented as a surveyed platform or a driving position.
export function stopLocations(data: ShuttleCampuses, trip: Ride) {
  return trip.route.map((sid, i) => {
    const k = campusForStop[sid],
      info = rideStop(trip, i),
      site = data[k];
    const f = site.features?.find((q) => q.id === info[1]);
    const anchor = i
      ? journeyLeg(trip, i - 1)?.points.at(-1)
      : journeyLeg(trip, 0)?.points[0];
    const p =
      f?.kind === "stop"
        ? combine(origin(site.center), f.p)
        : anchor || combine(origin(site.center), f?.p || [0, 0]);
    return {
      sid,
      i,
      k,
      p,
      label: f?.dropOnly ? info[0] : info[4] || schedule.stops[sid],
      time: trip.times[i],
      estimated: i === trip.route.length - 1 && trip.meta.estimated,
      ref: f?.boardingArea ? undefined : f?.id,
      building: f?.kind === "building",
      boarding: i === trip.start,
      alighting: i === trip.end,
    };
  });
}
export function routeExtent(data: ShuttleCampuses, trip: Ride): Bounds {
  const points = stopLocations(data, trip).flatMap((o) => {
    const site = data[o.k];
    return site.border
      ? site.border.flat(2).map((p) => combine(origin(site.center), p))
      : [o.p];
  });
  for (let i = 0; i < trip.route.length - 1; i++)
    points.push(...(journeyLeg(trip, i)?.points || []));
  const [l, b, r, t] = bounds(points);
  const padX = Math.max(100, (1430 - r + l) / 2),
    padY = Math.max(100, (1320 - t + b) / 2);
  return [l - padX, b - padY, r + padX, t + padY];
}
