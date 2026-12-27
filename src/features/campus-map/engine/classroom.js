import { english, t } from "./language.js";
import { clean } from "./room-code.js";
import { btn, esc, icon, url } from "./ui.js";

export function classroomSchedules(entries, signal, onChange) {
  const buildings = new Map();
  const cache = new Map();
  for (const entry of entries) {
    if (!buildings.has(entry.fid)) buildings.set(entry.fid, new Map());
    const rooms = buildings.get(entry.fid);
    rooms.set(entry.key, entry.code);
    if (entry.name) rooms.set(clean(entry.name), entry.code);
  }

  const key = (fid, date) => `${fid}|${date}`;
  async function load(fid, date, retry = false) {
    const rooms = buildings.get(fid);
    const id = key(fid, date);
    const existing = cache.get(id);
    if (!rooms || (existing && !(retry && existing.status === "error"))) return;
    cache.set(id, { status: "loading" });
    if (retry) onChange(fid, date);
    try {
      const params = new URLSearchParams({ date, building: fid });
      const response = await fetch(`/campus/map/lessons?${params}`, { signal });
      if (!response.ok) throw new Error("Schedule unavailable");
      const rows = await response.json();
      if (signal.aborted) return;
      const sessions = [];
      for (const [
        code,
        start,
        end,
        nameCn,
        section,
        jwId,
        ,
        name,
        nameEn,
      ] of rows) {
        const room = rooms.get(clean(code)) ?? rooms.get(clean(name));
        const title = (english && nameEn) || nameCn;
        if (room) sessions.push({ room, start, end, title, section, jwId });
      }
      cache.set(id, { status: "ready", sessions });
    } catch {
      if (signal.aborted) return;
      cache.set(id, { status: "error" });
    }
    onChange(fid, date);
  }

  return {
    has: (fid) => buildings.has(fid),
    load,
    get: (fid, date) => cache.get(key(fid, date)),
  };
}

export function classroomLessons(schedule, selectedRoom, hasPlan) {
  if (!schedule || schedule.status === "loading")
    return (
      '<p role="status">' + t("正在加载课程…", "Loading classes…") + "</p>"
    );
  if (schedule.status === "error")
    return (
      '<p role="status">' +
      t("课程加载失败", "Could not load classes") +
      "</p>" +
      btn("retry-lessons", "", t("重试", "Retry"), "inline-action")
    );
  const sessions = selectedRoom
    ? schedule.sessions.filter(({ room }) => room === selectedRoom)
    : schedule.sessions;
  if (!sessions.length)
    return (
      '<p role="status">' +
      t("当天无已公布课程", "No classes published for this date") +
      "</p>"
    );
  return sessions
    .map(
      ({ start, end, title, room, section, jwId }) =>
        '<div class="lesson-entry"><div class="lesson-time"><b>' +
        esc(start) +
        "</b><span>" +
        esc(end) +
        '</span></div><div class="lesson-title">' +
        url(
          `/catalog/sections/${encodeURIComponent(jwId)}`,
          title,
          "lesson-link",
        ) +
        "<small>" +
        esc(section) +
        "</small></div>" +
        (selectedRoom
          ? ""
          : btn(
              hasPlan ? "room" : "course-room",
              room,
              esc(room) + icon("ChevronRight", 13),
              "lesson-room",
              t(`选中教室 ${room}`, `Select classroom ${room}`),
            )) +
        "</div>",
    )
    .join("");
}
