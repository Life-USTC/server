import type { MapAssets, MapData, MapFeature } from "./atlas-types";
import { addVenueChild, venueOverride } from "./directory-model";
import policy, { type ClassroomRule, type PublishedHours } from "./venue-data";

// Every venue resolves by the same stable feature ID. A floor plan, a building
// outline and published opening hours are independent optional capabilities.
export function applyVenues(
  db: Pick<MapData, "directory"> & Pick<MapAssets, "campuses">,
) {
  for (const [id, v] of Object.entries(policy.children)) {
    if (db.directory[id]) continue;
    const campus = db.directory[v.parent]?.campus;
    if (!campus) continue;
    const site = db.campuses[campus];
    const host = site?.features.find((f) => f.id === v.parent);
    if (!site || !host) continue;
    addVenueChild(db.directory, id, v);
    site.features.push({
      id,
      kind: "counter",
      name: v.name,
      parent: host.id,
      location: v.address,
      cat: v.cat,
      p: [...host.p],
      h: host.h,
      level: v.level,
      match: "address",
    });
  }
  for (const [id, aliases] of Object.entries(policy.eventLocations)) {
    const row = db.directory[id];
    if (row && !policy.overrides[id])
      Object.assign(row, venueOverride(row, {}, aliases));
  }
  for (const [id, v] of Object.entries(policy.overrides)) {
    const row = db.directory[id];
    if (!row) continue;
    Object.assign(row, venueOverride(row, v, policy.eventLocations[id]));
    const site = row.campus ? db.campuses[row.campus] : undefined;
    const target = site?.features.find((f) => f.id === id);
    if (!target) continue;
    if (v.approximate) {
      target.approximate = true;
      target.parts = [];
    }
    if (v.refParent) {
      const host = site?.features.find((f) => f.id === v.refParent);
      if (host)
        Object.assign(target, {
          kind: "counter",
          parent: host.id,
          location: v.address,
          match: "address",
          h: v.anchorHeight ?? host.h,
        });
    }
  }
}
export function venueKind(
  plans: MapData["rooms"],
  f: Pick<MapFeature, "id"> | null | undefined,
) {
  return f && Object.keys(plans[f.id]?.floors || {}).length
    ? "classroom"
    : "place";
}
export function roomChoices(
  plans: MapData["rooms"],
  id: string,
  floor = "",
  code = "",
) {
  const record = plans[id]?.floors;
  if (!record) return null;
  const floors = Object.keys(record).sort((a, b) => Number(a) - Number(b));
  if (!floors.length) return null;
  const current =
    floors.find((n) => Object.hasOwn(record[n].rooms, code)) ||
    (Object.hasOwn(record, floor) ? floor : floors[0]);
  const codes = Object.keys(record[current].rooms).sort((a, b) =>
    a.localeCompare(b, "zh", { numeric: true }),
  );
  return { floors, current, codes };
}
export function calendarPolicy(
  id: string,
  date: string,
  time: string,
  code = "",
  level = "",
  rules: readonly ClassroomRule[] = policy.classroomRules,
) {
  const at = date + "T" + time;
  const rule = rules.find(
    (r) => at >= r.from && at < r.until && r.targets.includes(id),
  );
  if (!rule) return null;
  const levels = rule.allowLevels,
    names = rule.allowPrefixes;
  const closed =
    levels &&
    (!levels.length ||
      (!!level && !levels.includes(String(level))) ||
      (!!code &&
        names?.length &&
        !names.some((prefix) => code.startsWith(prefix))));
  const { state, kind, detail } =
    closed && rule.fallback ? rule.fallback : rule;
  return { title: rule.title, state, kind, detail, source: rule.source };
}
export function publishedWindow(
  id: string,
  date: string,
  isBreak: boolean,
): PublishedHours | null {
  const entry = policy.places[id];
  if (!entry) return null;
  const row = entry.hours?.find(
    (r) =>
      (!r.fromDate || date >= r.fromDate) && (!r.toDate || date <= r.toDate),
  );
  if (!row || (row.excludeBreaks && isBreak)) return null;
  if (row.closedWeekdays?.includes(new Date(date + "T00:00:00Z").getUTCDay()))
    return { label: row.label, state: "当日休息" };
  return row;
}
