import { english, t } from "./language";
import { clean } from "./room-code";
import { btn, esc, icon, url } from "./ui";

type ScheduleRoom = {
  fid: string;
  key: string;
  code: string;
  name?: string | null;
};

type Session = {
  room: string;
  start: string;
  end: string;
  title: string;
  section: string;
  jwId: number;
};

export type ClassroomSchedule =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; sessions: Session[] };

export function classroomSchedules(
  entries: Iterable<ScheduleRoom>,
  signal: AbortSignal,
  onChange: (fid: string, date: string) => void,
) {
  const buildings = new Map<string, Map<string, string>>();
  const cache = new Map<string, ClassroomSchedule>();
  for (const entry of entries) {
    let rooms = buildings.get(entry.fid);
    if (!rooms) {
      rooms = new Map();
      buildings.set(entry.fid, rooms);
    }
    rooms.set(entry.key, entry.code);
    if (entry.name) rooms.set(clean(entry.name), entry.code);
  }

  const key = (fid: string, date: string) => `${fid}|${date}`;
  async function load(fid: string, date: string, retry = false) {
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
      const [data, { lessonRows }] = await Promise.all([
        response.json(),
        import("../lesson-schema"),
      ]);
      if (signal.aborted) return;
      const sessions: Session[] = [];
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
      ] of lessonRows.parse(data)) {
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
    has: (fid: string) => buildings.has(fid),
    load,
    get: (fid: string, date: string) => cache.get(key(fid, date)),
  };
}

export type ClassroomSchedules = ReturnType<typeof classroomSchedules>;

export function classroomLessons(
  schedule: ClassroomSchedule | undefined,
  selectedRoom: string,
  hasPlan: boolean,
) {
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
          `/catalog/sections/${encodeURIComponent(String(jwId))}`,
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
