// A published floor is useful without a plan. A room number by itself is not evidence.
export function levelNumber(label) {
  const match = /^(\d+)F(?:｜|$)/.exec(label);
  return match?.[1] || "";
}
export function profileLevel(db, f, number) {
  if (!number || !f || f.kind !== "building" || !f.lv || +number > f.lv)
    return false;
  return !!db.profiles[f.id]?.list?.some(
    (v) => levelNumber(v) === String(number),
  );
}
export function planLevel(db, f, number) {
  return !!db.rooms[f.id] && Object.hasOwn(db.rooms[f.id].floors, number);
}
export function mapLevel(f, story, roomIndex, explicit, byId) {
  if (!f) return "";
  if (explicit) return explicit;
  if (f.level) return String(f.level);
  if (!story) return "";
  if (story.levels?.[f.id]) return String(story.levels[f.id]);
  const locations = story.rooms
    .map((code) => roomIndex.get(code.replace(/-/g, "")))
    .filter((r) => r?.fid === f.id);
  const unique = new Set(locations.map((r) => r.floor));
  if (unique.size === 1 && byId.has(f.id)) return locations[0].floor;
  return "";
}
