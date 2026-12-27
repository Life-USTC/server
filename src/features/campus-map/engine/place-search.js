import {
  buildingEnglishNames,
  englishName,
  englishPlace,
  shortEnglishPlace,
} from "./names.js";
import { roomChoice } from "./room-code.js";
import catalog from "./search-data.js";
import {
  areaOrder,
  campusNames,
  categoryNames,
  chineseLabel,
  clean,
} from "./ui.js";
import policy from "./venue-data.js";

const priorities = policy.priority;
export function priority(f) {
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
  .flatMap((key) => campusNames(key).map((name) => [key, clean(name)]))
  .sort((a, b) => b[1].length - a[1].length);
const directionWords = new Set(["EAST", "WEST", "NORTH", "SOUTH", "CENTRAL"]);

function withoutCampus(name, campus) {
  const prefix = prefixes.find(
    ([key, label]) => key === campus && name.startsWith(label),
  );
  return prefix ? name.slice(prefix[1].length) : name;
}

// Translate only the address prefix, then use the canonical room index. A
// shared name (for instance Teaching 3) must still match all of its wings.
function roomAliases() {
  const groups = new Map();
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
        if (!groups.has(alias)) groups.set(alias, new Set());
        groups.get(alias).add(building);
      }
    }
  }
  const aliases = new Map();
  for (const [label, group] of groups) {
    const [first] = group;
    const qualifier = first.names.find((name) =>
      catalog.buildings.every((b) => b.names.includes(name) === group.has(b)),
    );
    if (qualifier) aliases.set(label, qualifier);
  }
  return [...aliases].sort(([a], [b]) => b.length - a.length);
}
const buildingAliases = roomAliases();

export function mapRoomChoice(raw, index) {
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

export function matchPlaces(all, term, site, hasRooms, showCandidates) {
  const scoped = prefixes.find(
    ([, name]) =>
      term.startsWith(name) &&
      (term === name ? /^[A-Z]/.test(term) : !directionWords.has(name)),
  );
  const stem = scoped ? term.slice(scoped[1].length) : term;
  const exactAliases = new Set();
  const exactNames = new Set();
  const candidates = all
    .filter((f) => {
      if (site && f.key === site) return true;
      if (scoped && f.campus !== scoped[0]) return false;
      if (f.kind === "candidate" && !showCandidates) return false;
      if (!stem) return true;
      const chinese = chineseLabel(f);
      const english = englishPlace(f);
      const names = [
        f.name,
        ...(f.alias || "").split(/\s+/),
        chinese,
        english,
        englishName(chinese),
        shortEnglishPlace(f, chinese),
        ...buildingEnglishNames(f.key),
      ].map(clean);
      if (clean(f.name) === term || clean(english) === term)
        exactNames.add(f.id);
      const localNames = scoped
        ? names.map((name) => withoutCampus(name, f.campus))
        : names;
      if (names.includes(term) || localNames.includes(stem))
        exactAliases.add(f.id);
      return (
        names.some((name) => name.includes(term)) ||
        localNames.some((name) => name.includes(stem)) ||
        categoryNames(f.cat).some((name) => clean(name).includes(stem))
      );
    })
    .sort(
      (a, b) =>
        Number(exactNames.has(b.id)) - Number(exactNames.has(a.id)) ||
        Number(!!a.restaurants) - Number(!!b.restaurants) ||
        priority(b) - priority(a),
    );
  const named = candidates.filter((f) => exactNames.has(f.id));
  const exactPlaces = named.length
    ? named
    : candidates.filter((f) => exactAliases.has(f.id) && !f.restaurants);
  const places =
    exactPlaces.length && !site && !hasRooms ? exactPlaces : candidates;

  return { places, exactPlaces };
}
