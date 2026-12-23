import directory from "../data/directory.json";
import search from "../data/search.json";
import venue from "../data/venue.json";

type Place = {
  tile?: number[];
  name: string;
  key: string;
  cat: string;
  terms?: string;
  campus?: string;
};
const places = new Map<string, Place>(
  Object.entries({ ...directory, ...venue.children }),
);
const aliases = new Map<string, Set<string>>();
const byKey = new Map<string, string>();
const rooms = new Map<string, { code: string; id: string }>();
const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s·‐‑–—-]+/g, "");
function alias(value: string, id: string) {
  const key = normalize(value);
  if (
    key.length < 4 ||
    /^(.*\d+号?楼|学生公寓|师生活动中心|学生活动中心|综合体育馆|教学楼)$/.test(
      key,
    )
  )
    return;
  const ids = aliases.get(key) ?? new Set<string>();
  ids.add(id);
  aliases.set(key, ids);
}
for (const [id, row] of places) {
  if (Object.hasOwn(venue.suppressed, id)) continue;
  byKey.set(row.key, id);
  if (
    ["other", "road", "guess"].includes(row.cat) ||
    /(学院|学系|办公室|委员会|研究所)$/.test(row.name)
  )
    continue;
  alias(row.name, id);
  const prefixes =
    search.campuses[row.campus as keyof typeof search.campuses] ?? [];
  for (const term of row.terms?.split(" ") ?? [])
    if (prefixes.some((p) => term.startsWith(p))) alias(term, id);
  for (const p of prefixes)
    if (row.name.startsWith(p))
      for (const alt of prefixes) alias(alt + row.name.slice(p.length), id);
}
for (const [id, values] of Object.entries(venue.eventLocations))
  for (const value of values) alias(value, id);
for (const building of search.buildings) {
  const id = byKey.get(building.siteKey);
  if (id)
    for (const code of building.codes) rooms.set(normalize(code), { code, id });
}
for (const { code, fid } of venue.courseRooms)
  rooms.set(normalize(code), { code, id: fid });
const names = [...aliases.keys()].sort((a, b) => b.length - a.length);
export function destination(key: string) {
  const id = byKey.get(key) ?? key;
  const place = places.get(id);
  if (!place || !byKey.has(place.key)) return null;
  const site =
    place.campus ??
    places.get(venue.children[id as keyof typeof venue.children]?.parent)
      ?.campus;
  return {
    id,
    name: place.name,
    tile:
      place.tile ??
      places.get(venue.children[id as keyof typeof venue.children]?.parent)
        ?.tile,
    site,
    room: "",
    href: "/campus/map?place=" + encodeURIComponent(place.key),
  };
}
export function locate(text: string | null | undefined, address = false) {
  const found = new Map<string, NonNullable<ReturnType<typeof destination>>>();
  if (!text) return [];
  for (const match of text
    .normalize("NFKC")
    .toUpperCase()
    .matchAll(
      /(?<![A-Z0-9])(?:[A-Z]{0,3}\d?[A-Z]?[- ]?[A-Z]?\d{3,4}[A-Z]?)(?![A-Z0-9])/g,
    )) {
    const code = normalize(match[0]);
    if (/^\d+$/.test(code) && (!address || normalize(text) !== code)) continue;
    const item = rooms.get(code);
    if (!item) continue;
    const target = destination(item.id);
    if (target)
      found.set(item.code, {
        ...target,
        room: item.code,
        name: item.code,
        href: "/campus/map?room=" + encodeURIComponent(item.code),
      });
  }
  const input = normalize(text);
  const covered: string[] = [];
  for (const name of names) {
    if (!input.includes(name) || covered.some((other) => other.includes(name)))
      continue;
    const ids = aliases.get(name);
    if (ids?.size !== 1) continue;
    const id = [...ids][0];
    const target = destination(id);
    if (target && !Array.from(found.values()).some((x) => x.id === id))
      found.set(id, target);
    covered.push(name);
  }
  return [...found.values()];
}

// The free-text address and structured venue list are complementary.
// Resolve each field separately so one address cannot shadow another.
export function eventDestinations(
  location: string | null | undefined,
  places: unknown,
) {
  const labels = new Set<string>();
  if (location?.trim()) labels.add(location.trim());
  if (Array.isArray(places)) {
    for (const place of places) {
      const info = place?.placeInfo;
      if (typeof info === "string" && info.trim()) labels.add(info.trim());
    }
  }
  const links = new Map<string, ReturnType<typeof locate>[number]>();
  for (const label of labels) {
    for (const target of locate(label, true)) links.set(target.href, target);
  }
  return { label: [...labels].join(" · "), links: [...links.values()] };
}
