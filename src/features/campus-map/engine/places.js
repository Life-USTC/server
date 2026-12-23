import policy from "./venue-data.js";
// Building, service and room are distinct. A service may share a building marker,
// but its news and opening times never become those of the whole building.
export function applyDirectory(db) {
  const aliases = new Map(),
    news = new Map(db.news.map((a) => [a.id, a])),
    related = new Map();
  for (const site of Object.values(db.campuses))
    for (const f of site.features || []) {
      const row = db.directory[f.id];
      f.name = row.name;
      f.alias = row.terms;
      f.cat = row.cat;
      f.key = row.key;
      if (row.ref) {
        f.ref = row.ref;
        if (f.anonymous) {
          f.anonymous = false;
          f.referenceOnly = true;
        }
      }
      const redirect = policy.suppressed[f.id];
      if (redirect) {
        f.hidden = true;
        if (redirect.name) row.name = f.name = redirect.name;
        for (const k of [f.id, row.key, redirect.alias])
          aliases.set(k, redirect.ref);
      } else {
        aliases.set(row.key, f.id);
        aliases.set(f.id, f.id);
      }
      for (const old of row.legacyKeys || []) aliases.set(old, f.id);
      related.set(f.id, []);
    }
  for (const item of db.news)
    for (const id of item.places) related.get(id).push(item);
  return { news, aliases, related };
}
export const publishedBy = (a, date) => a.published <= date;
export function localStories(db, keys, day, topic = "全部") {
  return db.news.filter(
    (a) =>
      publishedBy(a, day) &&
      (topic === "全部" || topic === a.kind) &&
      (a.places.some((k) => keys.includes(db.directory[k].campus)) ||
        a.regions?.some((k) => keys.includes(k))),
  );
}
export function happeningAt(a, day, id) {
  return (a.runs || []).find(
    ([place, start, end]) =>
      (!id || id === place) && start <= day && day <= end,
  );
}
export function placeForStory(a, date, requested, campus, db) {
  if (a.places.includes(requested)) return requested;
  const run = happeningAt(a, date);
  if (run) return run[0];
  return (
    a.places.find((fid) => db.directory[fid].campus === campus) || a.places[0]
  );
}
export function readMapParams(search, hash) {
  // An explicit fragment is also supported when opened as a standalone file.
  const raw = new URLSearchParams(hash.slice(1));
  return raw.size ? raw : new URLSearchParams(search);
}
export function mapParameters(st, f, ride) {
  const p = new URLSearchParams();
  if (st.tab === "feeder") {
    p.set("feeder", st.feeder);
    p.set("place", st.boarding);
  } else if (st.tab === "network") {
    p.set("tab", "network");
    if (st.line) p.set("line", st.line);
    if (st.station) p.set("station", st.station);
  } else if (st.tab === "bus") {
    p.set("from", st.from);
    p.set("to", st.to);
    if (ride) p.set("trip", ride.key);
    if (st.stopIdx != null) p.set("stop", st.stopIdx);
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
  if (st.org) p.set("org", st.org);
  if (st.event) p.set("event", st.event);
  if (st.publisher) p.set("publisher", st.publisher);

  p.set("date", st.date);
  p.set("time", st.time);
  return p;
}
export function cleanDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + "T00:00:00Z");
  return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d;
}
export function projectDate(time) {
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
