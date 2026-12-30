import type { MapAssets, MapData, MapFeature, MapState } from "./atlas-types";
import { directoryKeys, type SuppressedVenue } from "./directory-model";
import type { MapStory } from "./records";
import policy from "./venue-data";

const suppressed: Readonly<Record<string, SuppressedVenue>> = policy.suppressed;

// Building, service and room are distinct. A service may share a building marker,
// but its news and opening times never become those of the whole building.
export function applyDirectory(
  db: Pick<MapAssets, "campuses"> & Pick<MapData, "directory" | "news">,
) {
  const aliases = new Map<string, string>(),
    news = new Map(db.news.map((a) => [a.id, a])),
    related = new Map<string, MapStory[]>();
  const campuses: MapData["campuses"] = {};
  for (const [campus, site] of Object.entries(db.campuses)) {
    const features = site.features.map((f) => {
      const row = db.directory[f.id];
      if (!row) throw new Error(`Missing map directory entry for ${f.id}`);
      f.name = row.name;
      f.alias = row.terms;
      f.cat = row.cat;
      if (row.ref) {
        f.ref = row.ref;
        if (f.anonymous) {
          f.anonymous = false;
          f.referenceOnly = true;
        }
      }
      const redirect = suppressed[f.id];
      if (redirect) {
        f.hidden = true;
        if (redirect.name) row.name = f.name = redirect.name;
      }
      for (const [key, id] of directoryKeys(f.id, row, suppressed))
        aliases.set(key, id);
      related.set(f.id, []);
      return Object.assign(f, { campus, key: row.key });
    });
    campuses[campus] = { ...site, features };
  }
  for (const item of db.news) {
    for (const id of item.places) {
      const items = related.get(id);
      if (!items) throw new Error(`Unknown publication destination: ${id}`);
      items.push(item);
    }
  }
  return { campuses, news, aliases, related };
}
export const publishedBy = (a: Pick<MapStory, "published">, date: string) =>
  a.published <= date;
export function readMapParams(search: string, hash: string) {
  // An explicit fragment is also supported when opened as a standalone file.
  const raw = new URLSearchParams(hash.slice(1));
  return raw.size ? raw : new URLSearchParams(search);
}
type URLState = Pick<
  MapState,
  | "mode"
  | "tab"
  | "feeder"
  | "boarding"
  | "line"
  | "station"
  | "from"
  | "to"
  | "rideKey"
  | "stopIdx"
  | "query"
  | "story"
  | "spread"
  | "room"
  | "floor"
  | "scope"
  | "campus"
  | "filter"
  | "newsFilter"
  | "topic"
  | "date"
  | "time"
>;

export function mapParameters(
  st: URLState,
  f: Pick<MapFeature, "key"> | null | undefined,
  ride: { key: string } | null | undefined,
) {
  const p = new URLSearchParams();
  if (st.mode === "2d") p.set("mode", "2d");
  if (st.tab === "feeder") {
    p.set("feeder", st.feeder);
    p.set("place", st.boarding);
  } else if (st.tab === "network") {
    p.set("tab", "network");
    if (st.line) p.set("line", st.line);
    if (st.station) p.set("station", st.station);
  } else if (st.tab === "bus") {
    p.set("from", String(st.from));
    p.set("to", String(st.to));
    if (ride?.key || st.rideKey) p.set("trip", ride?.key || st.rideKey);
    if (st.stopIdx != null) p.set("stop", String(st.stopIdx));
  } else if (st.query) p.set("q", st.query);
  else if (st.story) {
    p.set("publication", st.story);
    if (st.spread) p.set("show", st.spread);
    if (f) p.set("place", f.key);
  } else if (f && st.tab === "places") {
    if (st.room) p.set("room", st.room);
    else {
      p.set("place", f.key);
      if (st.floor) p.set("floor", st.floor);
    }
  } else {
    if (st.scope !== st.campus) {
      if (st.scope !== "all") p.set("scope", st.scope);
    } else p.set("campus", st.campus);
    if (st.filter !== "all") p.set("filter", st.filter);
    if (st.tab === "news") {
      p.set("tab", "news");
      p.set("feed", st.newsFilter);
      if (st.topic !== "全部") p.set("topic", st.topic);
    }
  }

  p.set("date", st.date);
  p.set("time", st.time);
  return p;
}
export function cleanDate(d: string | null | undefined): d is string {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + "T00:00:00Z");
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d;
}
export function projectDate(time: Date | number): [date: string, time: string] {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(time)
      .map(({ type, value }) => [type, value]),
  );
  return [
    [parts.year, parts.month, parts.day].join("-"),
    parts.hour + ":" + parts.minute,
  ];
}
