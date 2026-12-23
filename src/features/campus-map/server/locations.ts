import directory from "../data/directory.json";
import search from "../data/search.json";
import venue from "../data/venue.json";
import {
  addVenueChild,
  directoryKeys,
  venueOverride,
} from "../engine/directory-model.js";
import { clean, roomChoice } from "../engine/room-code.js";

type Place = {
  tile?: number[];
  name: string;
  key: string;
  cat: string;
  terms?: string;
  campus?: string;
  parent?: string;
  refParent?: string;
  legacyKeys?: string[];
};

const places: Record<string, Place> = { ...directory };
const overrides: Record<string, Partial<Place>> = venue.overrides;
const eventLocations: Record<string, string[]> = venue.eventLocations;
for (const [id, row] of Object.entries(venue.children))
  addVenueChild(places, id, row);
for (const id of new Set([
  ...Object.keys(overrides),
  ...Object.keys(eventLocations),
]))
  places[id] = venueOverride(
    places[id],
    overrides[id] ?? {},
    eventLocations[id],
  );

const byKey = new Map<string, string>(
  Object.entries(places).flatMap(([id, row]) =>
    directoryKeys(id, row, venue.suppressed),
  ),
);
const aliases = new Map<string, Set<string>>();
const canonical = new Map<string, Set<string>>();
const rooms = new Map<string, { code: string; id: string }>();
const roomTerms = new Map<string, Set<string>>();
const campuses: Record<string, string[]> = search.campuses;
const campusPrefixes = Object.entries(campuses)
  .flatMap(([site, prefixes]) => prefixes.map((prefix) => ({ site, prefix })))
  .sort((a, b) => b.prefix.length - a.prefix.length);
const normalizePlace = (value: string) =>
  value
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s·‐‑–—-]+/g, "");

function alias(value: string, id: string, index = aliases) {
  const key = normalizePlace(value);
  if (
    key.length < 4 ||
    /^(?:\d+号?楼|学生公寓|(?:师生|学生)?活动中心|综合体育馆|教学楼)$/.test(key)
  )
    return;
  const ids = index.get(key) ?? new Set<string>();
  ids.add(id);
  index.set(key, ids);
}

for (const [id, row] of Object.entries(places)) {
  if (
    Object.hasOwn(venue.suppressed, id) ||
    ["other", "road", "guess"].includes(row.cat) ||
    /(学院|学系|办公室|委员会|研究所)$/.test(row.name)
  )
    continue;
  alias(row.name, id, canonical);
  const original = directory[id as keyof typeof directory];
  if (original?.name && original.name !== row.name) alias(original.name, id);
  const prefixes = campuses[row.campus ?? ""] ?? [];
  for (const term of row.terms?.split(/\s+/) ?? [])
    if (prefixes.some((p) => term.startsWith(p))) alias(term, id);
  for (const term of eventLocations[id] ?? []) alias(term, id);
  for (const p of prefixes)
    if (row.name.startsWith(p))
      for (const alt of prefixes) {
        const name = alt + row.name.slice(p.length);
        alias(name, id, canonical);
        alias(name.split(/[（(]/, 1)[0], id, canonical);
      }
}
for (const building of search.buildings) {
  const id = byKey.get(building.siteKey);
  if (!id) continue;
  roomTerms.set(id, new Set([...building.names, ...building.codes]));
  for (const code of building.codes) rooms.set(clean(code), { code, id });
}
for (const { code, fid } of venue.courseRooms) {
  rooms.set(clean(code), { code, id: fid });
  roomTerms.get(fid)?.add(code);
}
const names = [...new Set([...aliases.keys(), ...canonical.keys()])].sort(
  (a, b) => b.length - a.length,
);
const resolvedNames = new Map(
  names.flatMap((name) => {
    const ids = canonical.get(name) ?? aliases.get(name);
    return ids?.size === 1 ? [[name, [...ids][0]] as const] : [];
  }),
);
const buildingNames = search.buildings.flatMap(({ names }) => names).map(clean);
const roomHeadings = [
  ...new Set([
    ...campusPrefixes.map(({ prefix }) => clean(prefix)),
    ...buildingNames,
    ...campusPrefixes.flatMap(({ prefix }) =>
      buildingNames.map((name) => clean(prefix) + name),
    ),
  ]),
].sort((a, b) => b.length - a.length);

export function locationTerms(id: string) {
  return [
    ...names.filter((name) => resolvedNames.get(name) === id),
    ...(roomTerms.get(id) ?? []),
  ].map(normalizePlace);
}

export function destination(key: string) {
  const id = byKey.get(key);
  const place = id ? places[id] : undefined;
  if (!id || !place) return null;
  const parent = places[place.parent ?? place.refParent ?? ""];
  return {
    id,
    name: place.name,
    tile: place.tile ?? parent?.tile,
    site: place.campus ?? parent?.campus,
    room: "",
    href: `/campus/map?place=${encodeURIComponent(place.key)}`,
  };
}

function classroom(value: string) {
  const { code } = roomChoice(value, rooms);
  const item = code ? rooms.get(clean(code)) : undefined;
  const target = item && destination(item.id);
  if (!item || !target) return null;
  return {
    ...target,
    room: item.code,
    name: item.code,
    href: `/campus/map?room=${encodeURIComponent(item.code)}`,
  };
}

const classroomTokens =
  /(?<![A-Z0-9])(?:[A-Z]{0,4}\d?[A-Z]?[- ]?[A-Z]?\d{3,4}[A-Z]?|\d{3,4})(?![A-Z0-9])/gi;
const maxRoomHeadingLength = Math.max(
  ...roomHeadings.map((heading) => heading.length),
);

function classroomMentions(value: string, address: boolean) {
  const normalized = value.normalize("NFKC");
  const targets = new Map<
    string,
    NonNullable<ReturnType<typeof destination>>
  >();
  for (const match of normalized.matchAll(classroomTokens)) {
    const token = match[0];
    const start = match.index ?? 0;
    const before = clean(
      normalized.slice(Math.max(0, start - maxRoomHeadingLength - 32), start),
    );
    const heading = roomHeadings.find((prefix) => before.endsWith(prefix));
    const numeric = /^\d+$/.test(clean(token));
    // Numeric codes in prose need a campus/building heading to distinguish
    // them from dates, quantities, and other incidental numbers.
    if (numeric && !address && !heading) continue;
    const target = classroom((heading ?? "") + token);
    if (!target) continue;
    const campus = campusPrefixes
      .filter(({ prefix }) => before.includes(clean(prefix)))
      .sort(
        (a, b) =>
          before.lastIndexOf(clean(b.prefix)) -
          before.lastIndexOf(clean(a.prefix)),
      )[0];
    if (campus && target.site !== campus.site) continue;
    targets.set(target.href, target);
  }
  return [...targets.values()];
}

export function locate(text: string | null | undefined, address = false) {
  const found = new Map<string, NonNullable<ReturnType<typeof destination>>>();
  if (!text) return [];
  for (const value of text
    .normalize("NFKC")
    .split(/[\n、,，。；;：:！!？?·/／]+/)) {
    const input = normalizePlace(value);
    if (!input) continue;
    const exact = classroom(value);
    if (exact && (address || !/^\d+(?:教室|室)?$/.test(input)))
      found.set(exact.href, exact);
    for (const target of classroomMentions(value, address))
      found.set(target.href, target);
    const covered: { start: number; end: number }[] = [];
    for (const name of names) {
      for (
        let start = input.indexOf(name);
        start >= 0;
        start = input.indexOf(name, start + name.length)
      ) {
        const end = start + name.length;
        if (covered.some((span) => start < span.end && end > span.start))
          continue;
        covered.push({ start, end });
        const id = resolvedNames.get(name);
        if (!id) continue;
        const target = destination(id);
        const campus = campusPrefixes.find(({ prefix }) =>
          input.slice(0, start).endsWith(prefix),
        );
        if (
          target &&
          (!campus || target.site === campus.site) &&
          ![...found.values()].some((x) => x.id === target.id)
        )
          found.set(target.href, target);
      }
    }
  }
  return [...found.values()];
}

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
  const entries = [...labels].map((label) => ({
    label,
    links: locate(label, true),
  }));
  const links = new Map<string, ReturnType<typeof locate>[number]>();
  for (const entry of entries)
    for (const target of entry.links) links.set(target.href, target);
  return {
    label: [...labels].join(" · "),
    links: [...links.values()],
    entries,
  };
}
