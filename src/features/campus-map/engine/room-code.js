import catalog from "./search-data.js";

export const clean = (s) =>
  String(s)
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s\-·‐‑–—.、()，,（）|#]/g, "");
// Keep a campus or building qualifier attached to the following room.
// A slash between two room numbers remains a list separator.
export function roomAddress(value) {
  return String(value)
    .normalize("NFKC")
    .replace(/(\p{Script=Han})[ \t:·/]+(?=[A-Za-z0-9])/gu, "$1");
}
export const reportedRooms = catalog.reported;

// A heading, a short room code and an unqualified address can all match
// multiple rooms. Never accept the first match when two campuses share a code.
export function buildRoomDirectory({
  buildings,
  campuses,
  reported = {},
  aliases = {},
}) {
  const sitesByCode = new Map(),
    exact = new Map(),
    short = new Map(),
    partial = new Map(),
    references = new Map();
  const add = (map, value, code) => {
    const k = clean(value);
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(clean(code));
  };
  const put = (name, number, code) => {
    add(exact, name + number, code);
    // A partial number should narrow the list without selecting a building.
    for (let size = 1; size < number.length; size++) {
      const start = number.slice(0, size);
      if (/\d/.test(start)) add(partial, name + start, code);
    }
  };
  for (const {
    siteKey,
    campus,
    names,
    codes,
    prefix = "",
    bare = false,
  } of buildings) {
    const sites = ["", ...(campuses[campus] || [])];
    for (const code of codes) {
      const key = clean(code),
        head = clean(prefix);
      const number =
        head && key.startsWith(head) ? key.slice(head.length) : key;
      for (const site of sites) {
        put(site, key, code);
        if ((bare || reported[number]?.[0] === siteKey) && number !== key)
          put(site, number, code);
        for (const name of names) {
          put(site + name, key, code);
          if (number !== key) put(site + name, number, code);
        }
      }
      if (!short.has(key)) short.set(key, code);
      if (siteKey) sitesByCode.set(key, siteKey);
    }
  }
  for (const [name, code] of Object.entries(aliases)) add(exact, name, code);
  for (const [name, record] of Object.entries(reported)) {
    const campus = record[0].split(".")[0];
    for (const qualifier of ["", ...(campuses[campus] || [])])
      references.set(clean(qualifier + name), record);
  }
  function resolve(raw, index) {
    const value = clean(roomAddress(raw)).replace(/(?:教室|室)$/, "");
    const has = (k) =>
      !index || (index instanceof Map ? index.has(k) : Object.hasOwn(index, k));
    const options = [...(exact.get(value) || [])].filter(has).sort();
    const reference = references.get(value);
    const [site = "", siteName = ""] =
      reference && !options.some((k) => sitesByCode.get(k) === reference[0])
        ? reference
        : [];
    const ambiguous = options.length + Number(Boolean(site)) > 1;
    const key = options.length === 1 && !site ? options[0] : value;
    const prefixes = options.length
      ? []
      : [...(partial.get(value) || [])].filter(has).sort();
    return {
      key,
      options,
      ambiguous,
      site,
      siteName,
      prefixes,
      code: ambiguous || site ? null : short.get(key) || null,
    };
  }
  return resolve;
}
export const roomChoice = buildRoomDirectory(catalog);
export function roomKey(raw, index) {
  return roomChoice(raw, index).key;
}

// A qualified address may contain no literal copy of its room code.
export function publicationTerms(query) {
  const term = clean(query);
  const { code } = roomChoice(query, undefined);
  return code && clean(code) !== term ? [term, clean(code)] : [term];
}
