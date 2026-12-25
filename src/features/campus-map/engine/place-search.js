import {
  areaOrder,
  campusFull,
  catName,
  clean,
  labelOf,
  shortName,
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

export function matchPlaces(all, term, site, hasRooms, showCandidates) {
  const scoped = areaOrder
    .flatMap((k) =>
      [campusFull[k], shortName[k]].map((name) => [k, clean(name)]),
    )
    .sort((a, b) => b[1].length - a[1].length)
    .find(([, name]) => term.startsWith(name) && term.length > name.length);
  const exactAliases = new Set();
  const candidates = all
    .filter((f) => {
      if (site && f.key === site) return true;
      if (scoped && f.campus !== scoped[0]) return false;
      if (f.kind === "candidate" && !showCandidates) return false;
      const names = [f.name, ...(f.alias || "").split(/\s+/), labelOf(f)].map(
        clean,
      );
      const words = [...names, clean(catName(f.cat))];
      const prefix = [campusFull[f.campus], shortName[f.campus]]
        .map(clean)
        .find((s) => term.startsWith(s));
      const stem = prefix ? term.slice(prefix.length) : term;
      if (names.includes(term) || (prefix && names.includes(stem)))
        exactAliases.add(f.id);
      return words.some((s) => s.includes(stem));
    })
    .sort(
      (a, b) =>
        Number(clean(b.name) === term) - Number(clean(a.name) === term) ||
        Number(!!a.restaurants) - Number(!!b.restaurants) ||
        priority(b) - priority(a),
    );
  const named = candidates.filter((f) => clean(f.name) === term);
  const exactPlaces = named.length
    ? named
    : candidates.filter((f) => exactAliases.has(f.id) && !f.restaurants);
  const places =
    exactPlaces.length && !site && !hasRooms ? exactPlaces : candidates;

  return { places, exactPlaces };
}
