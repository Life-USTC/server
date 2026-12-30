import { tileFrame } from "@life-ustc/campus-map";
import type { MapData, MapFeature, MapState } from "./atlas-types";
import { type ClassroomSchedules, classroomLessons } from "./classroom";
import { setContent } from "./content";
import { feederLinks } from "./feeders";
import { t } from "./language";
import type { Viewer } from "./map";
import type { mapRelations } from "./map-relations";
import { displayName } from "./names";
import { joinNames, placeName, quickRow, section } from "./panel-ui";
import type { RecordStore } from "./records";
import {
  availability,
  busStopDetail,
  busStopName,
  niceDate,
  type visibleNotices,
  weekText,
} from "./rules";
import schedule from "./services";
import type { shuttlePanel } from "./shuttlePanel";
import type { StoryFeed } from "./stories";
import {
  $$,
  attr,
  btn,
  catIcon,
  catName,
  esc,
  iBtn,
  icon,
  placeTitle,
  shortName,
} from "./ui";
import policy from "./venue-data";
import { roomChoices, venueKind } from "./venue-model";

export interface VenuePanelOptions {
  st: MapState;
  db: MapData;
  facets: ReadonlyMap<string, MapFeature>;
  all: readonly MapFeature[];
  view: Pick<Viewer, "world" | "transitMarks">;
  feed: StoryFeed;
  records: RecordStore;
  lessons: ClassroomSchedules;
  boardingMenu: ReturnType<typeof shuttlePanel>["boardingMenu"];
  noticesOf: (id: string) => ReturnType<typeof visibleNotices>;
  current: () => MapFeature | undefined;
  recordsAction: () => string;
  modal: (title: string, body: string) => void;
  writeVenueAddress: (section: string) => void;
}

export function outdoors(f: MapFeature) {
  return (
    !!f.openSpace ||
    ["area", "road", "walkway", "gate", "door", "passage"].includes(f.kind) ||
    f.cat === "gate" ||
    /广场$|像$|公园$/.test(f.name)
  );
}

export const slimHead = (
  title: string,
  s: string,
  kind = "MapPin",
  back = "reset-lens",
) =>
  '<div class="slim-title"><span class="slim-symbol">' +
  icon(kind, 19) +
  "</span><div><h2>" +
  esc(title) +
  "</h2>" +
  (s ? `<p>${esc(s)}</p>` : "") +
  "</div>" +
  iBtn(back, "", "X", t("清除选择", "Clear selection"), "slim-close") +
  "</div>";

export function createVenuePanels(
  options: VenuePanelOptions,
  relations: ReturnType<typeof mapRelations>,
) {
  const {
    st,
    db,
    facets,
    all,
    view,
    feed,
    records,
    lessons,
    boardingMenu,
    noticesOf,
    current,
    recordsAction,
    modal,
    writeVenueAddress,
  } = options;
  const { rooms: R, sources: S } = db;
  const {
    activityOrganizations,
    articleRow,
    eventRow,
    eventsAt,
    orgSpaces,
    placedSpaces,
  } = relations;
  function eventAction(f: MapFeature, style = "class-more") {
    const count = eventsAt(f).length;
    return count
      ? btn(
          "venue-tab",
          "events",
          icon("CalendarDays", 15) +
            t("活动 ", "Events ") +
            count +
            icon("ChevronRight", 13),
          style,
          t(
            `查看${st.room || f.name}的活动`,
            `Events at ${st.room || placeTitle(f)}`,
          ),
        )
      : "";
  }
  function linkedHere(f: MapFeature) {
    const events = eventsAt(f);
    const reading = records.reading || {};
    const stories = feed
      .tagged(f)
      .filter(
        (a) =>
          reading[a.id]?.kind !== "通知" &&
          (!st.room || a.rooms.includes(st.room)),
      );
    return { events, stories };
  }
  function inside(f: MapFeature) {
    const rooms = all.filter(
      (a) =>
        a.parent === f.id &&
        !f.restaurants?.includes(a.id) &&
        !a.hidden &&
        !/卫生间|厕所/.test(a.name),
    );
    const list =
      rooms
        .map((a) =>
          btn(
            "place",
            a.id,
            esc(placeName(a)) +
              "<small>" +
              esc(displayName((a.location || "").replace(f.name, ""))) +
              "</small>",
            "board-choice",
          ),
        )
        .join("") +
      orgSpaces(f)
        .map(({ id, o, room }) =>
          btn(
            "space",
            JSON.stringify([f.id, id, room]),
            `${esc(o.name)}<small>${esc(room)}</small>`,
            "board-choice",
          ),
        )
        .join("");
    return list ? `<div class="inside-list">${list}</div>` : "";
  }
  function placeTime(f: MapFeature) {
    const row = availability(f, st.date, st.time).find(
      (x) => x.periods?.length,
    );
    if (!row?.periods?.length) return "";
    return (
      "<span>" +
      esc(displayName(row.title)) +
      "</span><strong>" +
      esc(joinNames(row.periods.map((p) => p.join("–")))) +
      "</strong>"
    );
  }
  function aedInfo(f: MapFeature) {
    const at = policy.aed[f.id];
    return at == null
      ? ""
      : `<p class="aed-info"><b>AED</b> ${esc(displayName(at) || "")}</p>`;
  }
  function venueMarker(f: MapFeature) {
    const title =
      f.kind === "stop"
        ? busStopName(view.transitMarks?.get(f.id) || f.name)
        : st.room
          ? `${st.room} · ${placeName(f)}`
          : f.kind === "zone" && !f.name.includes("片区")
            ? placeName(f) + t("（片区）", " (area)")
            : placeTitle(f);
    const head =
      '<div class="pin-info"><b>' +
      esc(title) +
      "</b>" +
      iBtn("release", "", "X", t("取消选择", "Clear selection"), "pin-close") +
      "</div>" +
      aedInfo(f);
    if (f.kind === "road") return head;
    if (!st.room && (f.kind === "stop" || view.transitMarks?.has(f.id)))
      return (
        head +
        (f.boardingHint ? `<p>${esc(busStopDetail(f.boardingHint))}</p>` : "") +
        feederLinks(f.id, facets) +
        boardingMenu(f.id) +
        (noticesOf(f.id).length
          ? btn("venue-tab", "notices", t("通知", "Notices"), "pin-open")
          : "")
      );
    if (f.dropOnly) return head + feederLinks(f.id, facets);
    if (f.publicStop)
      return (
        head +
        '<div class="pin-row">' +
        (Object.values(schedule.feeders).some((r) => r.stops[0] === f.id)
          ? t("地铁接驳车始发站", "Metro feeder shuttle origin")
          : t("公交站", "Bus stop")) +
        (f.approximate ? t(" · 位置示意", " · Approximate location") : "") +
        "</div>" +
        feederLinks(f.id, facets)
      );
    const details =
      eventAction(f, "pin-open") +
      btn(
        "place-details",
        "",
        t("详情", "Details") + icon("ChevronRight", 13),
        "pin-open",
        t(`查看${f.name}详情`, `Details for ${placeTitle(f)}`),
      );
    if (f.restaurants) {
      const list = f.restaurants
        .flatMap((id) => {
          const restaurant = facets.get(id);
          return restaurant
            ? [btn("place", id, esc(placeName(restaurant)), "pin-restaurant")]
            : [];
        })
        .join("");
      return (
        head +
        '<div class="pin-restaurants">' +
        list +
        "</div>" +
        inside(f) +
        '<div class="pin-row">' +
        details +
        "</div>"
      );
    }
    const time = outdoors(f) ? "" : placeTime(f);
    const summary =
      (f.location ? esc(displayName(f.location)) : "") +
      (time ? icon("Clock3", 14) + time : "");
    return (
      head +
      inside(f) +
      '<div class="pin-row"><div class="pin-hours">' +
      summary +
      "</div>" +
      details +
      "</div>"
    );
  }
  function classroomNotice(f: MapFeature, floor = st.floor) {
    const notice = noticesOf(f.id).find((n) => n.tag === "教室");
    if (!notice) return null;
    const specific = availability(f, st.date, st.time, st.room, floor).find(
      (n) => n.source === notice.source,
    );
    return specific
      ? {
          ...notice,
          label: `${specific.title} · ${specific.state}`,
          info: specific.detail,
        }
      : notice;
  }
  function showClassCard(f: MapFeature | undefined): f is MapFeature {
    return (
      !!f &&
      (venueKind(R, f) === "classroom" || (!!st.room && lessons.has(f.id)))
    );
  }
  function classCard(f: MapFeature) {
    const room = st.room,
      {
        floors,
        current: floor,
        codes,
      } = roomChoices(R, f.id, st.floor, room) ?? {
        floors: [],
        current: st.floor,
        codes: [],
      };
    const title = room || placeName(f);
    const sub = [
      shortName[f.campus],
      room && placeName(f),
      st.floor && `${st.floor}F`,
    ]
      .filter(Boolean)
      .join(" · ");
    const alert = classroomNotice(f, floor);
    const warning = alert
      ? btn(
          "notice-detail",
          alert.source,
          icon("TriangleAlert", 15) +
            esc(alert.label) +
            icon("ChevronRight", 14),
          "status-warning",
        )
      : "";
    const levels = floors
      .map((k) =>
        btn(
          "floor",
          k,
          `${k}F`,
          `floor-button${k === floor ? " on" : ""}`,
          t(`查看 ${k} 层`, `View floor ${k}`),
          `aria-pressed="${k === floor}"`,
        ),
      )
      .join("");
    const options = codes
      .map((k) =>
        btn(
          "room",
          k,
          esc(k),
          k === room ? "on" : "",
          "",
          `aria-pressed="${k === room}"`,
        ),
      )
      .join("");
    const header = slimHead(title, sub, "GraduationCap", "release");
    const roomList = codes.length
      ? `<div class="mini-rooms" role="group" aria-label="${attr(t(`${floor}F 教室`, `Floor ${floor} classrooms`))}">${options}</div>`
      : "";
    const roomPicker =
      room && roomList
        ? `<details class="room-picker" data-room-picker="${attr(`${f.id}/${floor}/${room}`)}"><summary>${t("同层教室", "Classrooms on this floor")}</summary>` +
          roomList +
          "</details>"
        : "";
    return (
      '<div class="class-card">' +
      header +
      aedInfo(f) +
      warning +
      (levels
        ? '<nav class="floor-select" aria-label="' +
          attr(t("切换楼层", "Choose a floor")) +
          '">' +
          levels +
          "</nav>"
        : "") +
      (room ? "" : roomList) +
      eventAction(f) +
      recordsAction() +
      (room
        ? agenda(f) + roomPicker
        : btn(
            "place-details",
            "",
            t("课程与动态", "Classes and updates"),
            "class-more",
          )) +
      "</div>"
    );
  }
  function lessonItems(fid: string, date: string, room: string) {
    return classroomLessons(lessons.get(fid, date), room, !!R[fid]);
  }
  function refreshAgendas(fid: string, date: string) {
    for (const content of $$(
      "#content .lesson-items, #modal[open] .lesson-items",
    )) {
      if (content.dataset.building === fid && content.dataset.date === date)
        setContent(content, lessonItems(fid, date, content.dataset.room ?? ""));
    }
  }
  function agenda(f: MapFeature) {
    void lessons.load(f.id, st.date);
    const head = btn(
      "time",
      "",
      `${icon("CalendarDays", 14) + niceDate(st.date)} ${weekText(st.date)}`,
      "inline-action",
      t("选择课程日期", "Choose a class date"),
    );
    return (
      '<section class="room-agenda" aria-label="' +
      attr(t("课程表", "Class schedule")) +
      '"><div class="agenda-lead"><strong>' +
      t("课程表", "Class schedule") +
      "</strong>" +
      head +
      "</div>" +
      `<div class="lesson-items" data-building="${attr(f.id)}" data-date="${attr(st.date)}" data-room="${attr(st.room)}">` +
      lessonItems(f.id, st.date, st.room) +
      "</div></section>"
    );
  }
  function venueInfo(f: MapFeature) {
    const row = db.directory?.[f.id];
    const at = f.external
      ? (f.location ?? "")
      : row?.address ||
        f.location ||
        [shortName[f.campus], catName(f.cat)].filter(Boolean).join(" · ");
    const rows = availability(f, st.date, st.time, st.room, st.floor);
    const schedule = (
      outdoors(f) || f.external ? [] : rows.filter((x) => x.periods?.length)
    )
      .map((x) => {
        const time = x.periods?.length
          ? joinNames(x.periods.map((p) => p.join("–")))
          : x.state;

        return (
          '<div class="service-period"><div><b>' +
          esc(displayName(x.title)) +
          "</b><strong>" +
          esc(time) +
          "</strong></div>" +
          "</div>"
        );
      })
      .join("");
    return (
      '<div class="venue-summary"><p>' +
      esc(displayName(at)) +
      "</p>" +
      schedule +
      "</div>"
    );
  }
  function openVenue(key = "") {
    const f = current();
    if (!f) return;
    const { events, stories } = linkedHere(f);
    const room = st.room,
      plan = venueKind(R, f) === "classroom";
    const choices: [key: string, name: string, render: () => string][] = [];
    const spaces = room
      ? []
      : all.filter(
          (a) => a.parent === f.id && !a.hidden && !/卫生间|厕所/.test(a.name),
        );
    const related = room ? "" : placedSpaces(f);
    if (related)
      choices.push([
        "org",
        t("相关机构", "Related organizations"),
        () => related,
      ]);
    if (lessons.has(f.id))
      choices.push(["courses", t("课程", "Classes"), () => agenda(f)]);
    if (events.length)
      choices.push([
        "events",
        t("活动", "Events"),
        () =>
          '<div class="venue-list">' +
          events.map(eventRow).join("") +
          "</div>" +
          section(
            t("活动相关组织", "Participating organizations"),
            activityOrganizations(events),
          ),
      ]);
    if (stories.length)
      choices.push([
        "news",
        t("新闻", "News"),
        () =>
          '<div class="venue-list">' +
          stories.map((a) => articleRow(a)).join("") +
          "</div>",
      ]);
    if (spaces.length)
      choices.push([
        "spaces",
        f.openSpace
          ? t("场内地点", "Places in this area")
          : t("楼内场所", "Places in this building"),
        () =>
          spaces
            .map((a) =>
              quickRow(
                "place",
                a.id,
                catIcon(a.cat),
                placeTitle(a),
                displayName(a.location) || "",
              ),
            )
            .join(""),
      ]);
    if (
      !plan ||
      availability(f, st.date, st.time).some((row) => row.periods?.length)
    )
      choices.push([
        "info",
        t("地点信息", "Place information"),
        () => venueInfo(f),
      ]);
    const updates = Object.entries(records.reading || {})
      .filter(
        ([, a]) =>
          a.kind === "通知" &&
          a.ids.includes(f.id) &&
          a.date <= st.date &&
          (!room || a.rooms.includes(room)),
      )
      .sort(([, a], [, b]) => b.date.localeCompare(a.date));
    const currentNotices = room
      ? []
      : noticesOf(f.id).filter(
          (n) =>
            !updates.some(([id]) => S[n.source]?.[2]?.endsWith(`/news/${id}`)),
        );
    if (updates.length || currentNotices.length)
      choices.push([
        "notices",
        t("通知", "Notices"),
        () =>
          updates
            .map(([id, a]) =>
              quickRow("story", id, "BellRing", a.title, a.date),
            )
            .join("") +
          currentNotices
            .map((n) =>
              quickRow("notice-detail", n.source, "BellRing", n.label, ""),
            )
            .join(""),
      ]);
    const preferred = plan || (room && lessons.has(f.id)) ? "courses" : "info";
    choices.sort(
      (a, b) => Number(b[0] === preferred) - Number(a[0] === preferred),
    );
    const active =
      choices.find(([k]) => k === (key || preferred)) ||
      choices.find(([k]) => k !== "org") ||
      choices[0];
    if (!active) return;
    const tabs =
      choices.length > 1
        ? '<div class="venue-tabs" role="group" aria-label="' +
          attr(t("地点详情", "Place details")) +
          '">' +
          choices
            .map(([k, name]) =>
              btn(
                "venue-tab",
                k,
                name,
                k === active[0] ? "active" : "",
                "",
                `aria-pressed="${k === active[0]}"`,
              ),
            )
            .join("") +
          "</div>"
        : "";
    const title = room || placeTitle(f);
    const site = view.world.index[f.campus],
      frame = tileFrame(site),
      [x, y] = (view.world.byId.get(f.id) ?? f).p;
    const px = frame.w / 2 + (x - frame.cx) * frame.zoom,
      py = frame.h / 2 - (y - frame.cy) * frame.zoom * Math.cos(frame.tilt);
    const hero =
      '<div class="place-cover"><img alt="" src="/atlas/sites/' +
      f.campus +
      '.webp" style="width:' +
      frame.w +
      "px;left:calc(50% - " +
      px +
      "px);top:calc(50% - " +
      py +
      'px)">' +
      icon("MapPin", 28) +
      "</div>";
    writeVenueAddress(active[0]);
    modal(
      title,
      (room ? "" : hero) +
        '<div class="venue-body" data-section="' +
        active[0] +
        '">' +
        tabs +
        active[2]() +
        recordsAction() +
        "</div>",
    );
  }

  return {
    classCard,
    openVenue,
    placeTime,
    refreshAgendas,
    showClassCard,
    venueMarker,
  };
}
