import {
  buildingEnglishNames,
  englishName,
  englishPlace,
  shortEnglishPlace,
} from "./names";
import { type RoomIndex, roomChoice } from "./room-code";
import catalog, { type RoomBuilding } from "./search-data";
import {
  areaOrder,
  campusNames,
  categoryNames,
  chineseLabel,
  clean,
} from "./ui";
import policy from "./venue-data";

interface SearchPlace {
  id: string;
  key?: string;
  campus?: string;
  name: string;
  cat: string;
  alias?: string;
  archived?: boolean;
  limit?: string;
  anonymous?: boolean;
  match?: string;
  kind?: string;
  publicStop?: boolean;
  restaurants?: readonly string[];
}

const priorities = policy.priority;
export function priority(f: SearchPlace) {
  if (f.archived) return 0;
  const i = priorities.indexOf(f.id);
  if (i >= 0) return 1000 - i;
  if (f.limit) return 3;
  if (f.kind === "door") return 5;
  if (f.kind === "passage") return 120;
  if (f.kind === "candidate") return 1;
  if (f.kind === "counter") return 172;
  if (f.anonymous && !f.match) return 2;
  if (f.cat === "gate") return f.name.includes("未命名") ? 10 : 180;
  return f.cat === "class"
    ? 200
    : f.cat === "library"
      ? 190
      : f.cat === "food"
        ? 160
        : f.cat === "home"
          ? 28
          : f.cat === "building"
            ? 30
            : 94;
}

const prefixes = areaOrder
  .flatMap((key: string) =>
    campusNames(key).map((name: string): [string, string] => [
      key,
      clean(name),
    ]),
  )
  .sort((a, b) => b[1].length - a[1].length);
const directionWords = new Set(["EAST", "WEST", "NORTH", "SOUTH", "CENTRAL"]);

function withoutCampus(name: string, campus: string | undefined) {
  const prefix = prefixes.find(
    ([key, label]) => key === campus && name.startsWith(label),
  );
  return prefix ? name.slice(prefix[1].length) : name;
}

// Translate only the address prefix, then use the canonical room index. A
// shared name (for instance Teaching 3) must still match all of its wings.
function roomAliases() {
  const groups = new Map<string, Set<RoomBuilding>>();
  for (const building of catalog.buildings) {
    const labels = [
      ...buildingEnglishNames(building.siteKey),
      ...building.names
        .map(englishName)
        .filter((name, i) => name !== building.names[i]),
    ];
    // Some names already include the campus consumed by the query parser,
    // for example East Campus New Mathematics Building.
    for (const name of labels.map(clean)) {
      for (const alias of [name, withoutCampus(name, building.campus)]) {
        if (!alias) continue;
        let buildings = groups.get(alias);
        if (!buildings) {
          buildings = new Set<RoomBuilding>();
          groups.set(alias, buildings);
        }
        buildings.add(building);
      }
    }
  }
  const aliases = new Map<string, string>();
  for (const [label, group] of groups) {
    const [first] = group;
    const qualifier = first?.names.find((name) =>
      catalog.buildings.every((b) => b.names.includes(name) === group.has(b)),
    );
    if (qualifier) aliases.set(label, qualifier);
  }
  return [...aliases].sort(([a], [b]) => b.length - a.length);
}
const buildingAliases = roomAliases();

export function mapRoomChoice(raw: string, index?: RoomIndex) {
  const original = roomChoice(raw, index);
  if (
    original.options.length ||
    original.site ||
    original.prefixes.length ||
    !/[a-z]/i.test(raw) ||
    !/\d/.test(raw)
  )
    return original;
  const term = clean(String(raw).replace(/\brooms?\s+(?=[a-z\d])/gi, ""));
  const campus = prefixes.find(
    ([key, label]) => catalog.campuses[key] && term.startsWith(label),
  );
  const prefix = campus ? catalog.campuses[campus[0]][0] : "";
  const rest = campus ? term.slice(campus[1].length) : term;
  const match = buildingAliases.find(([alias]) => rest.startsWith(alias));
  const translated = match ? match[1] + rest.slice(match[0].length) : rest;
  return roomChoice(prefix + translated, index);
}

function indexPlace<T extends SearchPlace>(feature: T) {
  const chinese = chineseLabel(feature);
  const english = englishPlace(feature);
  const names = [
    ...new Set(
      [
        feature.name,
        ...(feature.alias || "").split(/\s+/),
        chinese,
        english,
        englishName(chinese),
        shortEnglishPlace(feature, chinese),
        ...buildingEnglishNames(feature.key),
      ].map(clean),
    ),
  ];
  return {
    feature,
    names,
    canonical: [clean(feature.name), clean(english)],
    local: names.map((name) => withoutCampus(name, feature.campus)),
    categories: categoryNames(feature.cat).map(clean),
    rank: priority(feature),
  };
}

// A mount fixes the directory, aliases and locale. Build the index on the
// first query, then only evaluate the scope and match rules as the user types.
export function createPlaceSearch<T extends SearchPlace>(all: readonly T[]) {
  let index: ReturnType<typeof indexPlace<T>>[] | undefined;
  return function matchPlaces(
    term: string,
    site: string,
    hasRooms: boolean,
    showCandidates: boolean,
  ) {
    index ??= all
      .map(indexPlace)
      .sort(
        (a, b) =>
          Number(!!a.feature.restaurants) - Number(!!b.feature.restaurants) ||
          b.rank - a.rank,
      );
    const scoped = prefixes.find(
      ([, name]) =>
        term.startsWith(name) &&
        (term === name ? /^[A-Z]/.test(term) : !directionWords.has(name)),
    );
    const stem = scoped ? term.slice(scoped[1].length) : term;
    const named: T[] = [],
      aliases: T[] = [],
      matches: T[] = [];
    for (const { feature, canonical, names, local, categories } of index) {
      if (site && feature.key === site) {
        matches.push(feature);
        continue;
      }
      if (scoped && feature.campus !== scoped[0]) continue;
      if (feature.kind === "candidate" && !showCandidates) continue;
      if (!stem) {
        matches.push(feature);
        continue;
      }
      if (canonical.includes(term)) {
        named.push(feature);
        continue;
      }
      if (names.includes(term) || (scoped && local.includes(stem))) {
        if (!feature.restaurants) aliases.push(feature);
      } else if (
        !names.some((name) => name.includes(term)) &&
        !(scoped && local.some((name) => name.includes(stem))) &&
        !categories.some((name) => name.includes(stem))
      )
        continue;
      matches.push(feature);
    }
    const exactPlaces = named.length ? named : aliases;
    const places =
      exactPlaces.length && !site && !hasRooms
        ? exactPlaces
        : named.concat(matches);
    return { places, exactPlaces };
  };
}
