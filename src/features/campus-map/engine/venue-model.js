import policy from "./venue-data.js";

// Every venue resolves by the same stable feature ID. A floor plan, a building
// outline and published opening hours are independent optional capabilities.
export function applyVenues(db, reading) {
  for (const [id, v] of Object.entries(policy.children)) {
    if (db.directory[id]) continue;
    const campus = db.directory[v.parent]?.campus;
    const site = db.campuses[campus],
      host = site?.features.find((f) => f.id === v.parent);
    if (!host) continue;
    db.directory[id] = { ...v, campus };
    site.features.push({
      id,
      kind: "counter",
      parent: host.id,
      location: v.address,
      cat: v.cat,
      p: host.p.slice(),
      h: host.h,
      level: v.level,
      match: "address",
    });
  }
  for (const [id, v] of Object.entries(policy.overrides)) {
    const row = db.directory[id];
    if (!row) continue;
    const { terms = "", ...override } = v;
    row.terms = [row.terms, row.name, terms].filter(Boolean).join(" ");
    Object.assign(row, override);
    if (v.approximate) {
      const f = db.campuses[row.campus]?.features.find((o) => o.id === id);
      if (f) {
        f.approximate = true;
        f.parts = [];
      }
    }
    if (v.refParent) {
      const site = db.campuses[row.campus];
      const target = site?.features.find((f) => f.id === id),
        host = site?.features.find((f) => f.id === v.refParent);
      if (host && target)
        Object.assign(target, {
          kind: "counter",
          parent: host.id,
          location: v.address,
          match: "address",
          h: v.anchorHeight ?? host.h,
        });
    }
  }
  const previous = new Map(db.news.map((a) => [a.id, a]));
  db.news = db.news.filter((a) => !Object.hasOwn(reading, a.id));
  for (const [id, item] of Object.entries(reading)) {
    const places = item.ids.filter((i) => db.directory[i]);
    if (!places.length) continue;
    db.news.push({
      kind: item.kind,
      summary: "",
      at: {},
      url: "/news/" + id,
      ...previous.get(id),
      id,
      title: item.title,
      source: item.source,
      published: item.date,
      places,
      rooms: item.rooms,
    });
  }
  db.news.sort((a, b) => b.published.localeCompare(a.published));
}
export function venueKind(plans, f) {
  return f && Object.keys(plans[f.id]?.floors || {}).length
    ? "classroom"
    : "place";
}
export function roomChoices(plans, id, floor = "", code = "") {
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
  id,
  date,
  time,
  code = "",
  level = "",
  rules = policy.classroomRules,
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
  const { state, kind, detail } = closed ? rule.fallback : rule;
  return { title: rule.title, state, kind, detail, source: rule.source };
}
export function publishedWindow(id, date, isBreak) {
  const entry = policy.places[id];
  if (!entry) return null;
  const row = entry.hours?.find(
    (r) =>
      (!r.fromDate || date >= r.fromDate) && (!r.toDate || date <= r.toDate),
  );
  if (!row) return { label: "开放时间", state: "时间待确认" };
  if (row.excludeBreaks && isBreak)
    return { label: row.label, state: "假期时段待确认" };
  if (row.closedWeekdays?.includes(new Date(date + "T00:00:00Z").getUTCDay()))
    return { label: row.label, state: "当日休息" };
  return row;
}
export function lessonLookup(byRoom, clean, week) {
  // Index once, independent of the number of buildings or classes in the term.
  const groups = new Map(),
    available = new Set();
  for (const [date, rows] of Object.entries(week)) {
    for (const [room, start, end, title, section, jwId, id] of rows) {
      const item = byRoom.get(clean(room));
      if (!item) continue;
      const key = date + "|" + item.fid;
      available.add(item.fid);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({
        room,
        start,
        end,
        title,
        section,
        jwId,
        id,
        floor: item.floor,
      });
    }
  }
  return {
    dates: Object.keys(week).sort(),
    has: (fid) => available.has(fid),
    at(date, fid, room = "") {
      if (!Object.hasOwn(week, date)) return null;
      const matches = groups.get(date + "|" + fid) || [];
      return room ? matches.filter((m) => room === m.room) : matches;
    },
  };
}
