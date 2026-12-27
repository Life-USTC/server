import { feederOptions } from "./feeders.js";
import { english, t as translate } from "./language.js";
import { platformEstimate } from "./platform.js";
import {
  boardingReferences,
  busStopDetail,
  busStopName,
  campusForStop,
  datedLabel,
  nextTrip,
  rideOptions,
  rideStop,
  routeLabel,
  stopByCampus,
  stopInfo,
  stopOptions,
  weekText,
} from "./rules.js";
import schedule from "./services.js";
import { stationName } from "./stations.js";
import { btn, esc, iBtn, icon, labelOf, url } from "./ui.js";
export function shuttlePanel({
  B,
  st,
  resetQuery,
  normalSheet,
  render,
  pick,
  C,
  facets,
  setPlace,
  toast,
  links,
  source,
  badge,
  note,
  dateBadge,
  dateType,
  timetableFeedback,
  empty,
  alternate,
  section,
  hint,
}) {
  function selectStops(id, target) {
    const options = [
      ...stopOptions.map((k) => [k, stopName(k)]),
      ...(target === "from" || campusForStop[st.from] === "high"
        ? feederOptions.map((name) => [
            name,
            translate(name + "地铁站", stationName(name) + " Metro"),
          ])
        : []),
    ]
      .map(
        ([key, name]) =>
          '<option value="' +
          esc(key) +
          '"' +
          (id === key ? " selected" : "") +
          ">" +
          esc(name) +
          "</option>",
      )
      .join("");
    return (
      '<label class="stop-select"><span>' +
      (target === "from"
        ? translate("出发", "From")
        : translate("到达", "To")) +
      '</span><select id="' +
      target +
      '" aria-label="' +
      (target === "from"
        ? translate("出发校车站", "Departure shuttle stop")
        : translate("到达校车站", "Arrival shuttle stop")) +
      '">' +
      options +
      "</select>" +
      icon("ChevronDown", 15) +
      "</label>"
    );
  }
  function getOptions() {
    return rideOptions(B, st.date, st.from, st.to);
  }
  function selectedTrip(rows = getOptions()) {
    return (
      rows.find((r) => r.key === st.rideKey) || nextTrip(rows, st.time) || null
    );
  }
  function openTransit(a, b, rideKey = "") {
    if (st.tab === "places" && st.selected)
      st.savedPlace = { fid: st.selected, room: st.room };
    st.story = "";
    st.spread = "";
    st.from = +a;
    st.to = +b;
    st.tab = "bus";
    st.mode = st.preferred;
    st.stopIdx = null;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.rideKey = rideKey;
    st.tripReturn = null;
    resetQuery();
    normalSheet();
    render("reset");
  }
  function travel(f) {
    const ref = boardingReferences(B, st.date, f.campus).find(
      (v) => v.fid === f.id,
    );
    if (!ref && (f.kind === "stop" || f.publicStop)) return pick(f.id);
    const sid = ref?.id || stopByCampus[f.campus];
    if (!sid) return openTransit(st.from, st.to);
    const depart = !!ref || f.kind === "stop";
    const pairs = stopOptions.map((k) => (depart ? [sid, k] : [k, sid]));
    const choices = pairs
      .map(([a, b]) => ({ a, b, rows: rideOptions(B, st.date, a, b) }))
      .filter((v) => v.rows.length);
    const best = choices.sort((a, b) =>
      (nextTrip(a.rows, st.time)?.depart || "99").localeCompare(
        nextTrip(b.rows, st.time)?.depart || "99",
      ),
    )[0];
    openTransit(
      best?.a ?? sid,
      best?.b ?? stopOptions.find((k) => campusForStop[k] !== f.campus),
    );
  }
  const stopName = (id) => busStopName(datedLabel(B, st.date, id));
  function departuresAt(fid) {
    const results = new Map();
    for (const key of B.patterns[B.dates[st.date]?.[0]] || []) {
      const t = B.trips[key],
        route = B.routes[t.route];
      for (let i = 0; i < route.length - 1; i++) {
        const from = route[i],
          to = route.at(-1);
        if (
          rideStop({ route, table: t.table }, i)[1] !== fid ||
          campusForStop[from] === campusForStop[to]
        )
          continue;
        const depart = t.times[i];
        const rank = depart
          ? (depart >= st.time ? "0" : "1") + depart
          : "2" + (t.times[0] >= st.time ? "0" : "1") + t.times[0];
        const line = route.join("-");
        if (!results.has(line) || results.get(line).rank > rank)
          results.set(line, {
            line,
            from,
            to,
            key,
            depart,
            rank,
            via: route
              .map((k) => busStopName(routeLabel(k, t.table)))
              .join(" → "),
          });
      }
    }
    return [...results.values()].sort((a, b) => a.rank.localeCompare(b.rank));
  }
  function boardingMenu(fid) {
    const feedback = timetableFeedback();
    if (feedback) return feedback;
    const options = departuresAt(fid);
    const choices = options.map((o) => {
      const time = o.depart
        ? o.depart >= st.time
          ? o.depart
          : translate("今日已结束", "Service ended today")
        : translate(
            B.trips[o.key].times[0] + " 始发",
            "Leaves origin at " + B.trips[o.key].times[0],
          );
      return btn(
        "scheduled-trip",
        o.key,
        "<b>" + esc(o.via) + "</b><span>" + time + "</span>",
        "board-choice",
        "",
        'data-from="' + o.from + '" data-to="' + o.to + '"',
      );
    });
    return (
      '<div class="inside-list destinations">' +
      (choices.join("") ||
        (B.dates[st.date]
          ? translate(
              "本站当日无出发班次",
              "No departures from this stop on this date",
            )
          : translate("当天时刻表尚未收录", "No timetable for this date"))) +
      "</div>"
    );
  }
  function jumpStop(i) {
    const ride = selectedTrip();
    if (!ride || !ride.route[i]) return;
    render(setStop(i, ride));
  }
  function setStop(i, ride) {
    const sid = ride.route[i],
      k = campusForStop[sid],
      ref = rideStop(ride, i)[1];
    st.stopIdx = i;
    st.selected = "";
    st.room = "";
    st.floor = "";
    st.filter = "all";
    if (C[k]?.features) {
      st.campus = k;
      st.scope = k;
      st.mode = st.preferred;
      if (ref && facets.has(ref)) setPlace(ref, "", true);
    } else {
      st.mode = st.preferred;
      st.stopIdx = null;
      toast(
        translate(
          "仅标出园区方位，未收录校内三维建筑。",
          "The marker shows the campus area. A 3D model is unavailable here.",
        ),
      );
    }
    return ref ? "focus" : "reset";
  }
  function recordedTime(ride, index) {
    if (!ride.times[index] && index === ride.end) {
      const info = platformEstimate(ride);
      if (info) return translate("约 ", "About ") + info.value;
    }
    if (!ride.times[index])
      return index === ride.route.length - 1
        ? translate("未列到时", "Arrival time unavailable")
        : translate("途经 · 未列时刻", "Passes this stop · No posted time");
    if (index === ride.route.length - 1 && ride.meta.estimated)
      return translate("约 ", "About ") + ride.times[index];
    return ride.times[index];
  }
  function tripSource(t) {
    const src = schedule.sources[t.table];
    const sourceUrl = schedule.sourceLinks[t.table] || t.meta.url;
    const q = new URLSearchParams({
      from: String(st.from),
      to: String(st.to),
      date: st.date,
    });
    return links([
      url(sourceUrl, translate("当期时刻表", "Current timetable"), "source"),
      url(
        `/catalog/bus?${q}`,
        translate("完整时刻表", "Full timetable"),
        "source",
      ),
      schedule.adjustments[src]
        ? source(
            schedule.adjustments[src],
            translate("调整通知", "Service update"),
          )
        : "",
    ]);
  }
  function rideBody(ride) {
    const list = ride.route
      .map((id, i) => {
        const name = busStopName(routeLabel(id, ride.table));
        const on = i === ride.start,
          off = i === ride.end;
        const sel = i === st.stopIdx;
        const label = on
          ? translate("上车", "Board")
          : off
            ? translate("下车", "Alight")
            : i > ride.start && i < ride.end
              ? translate("途经", "Via")
              : "";
        return (
          '<li class="ride-node ' +
          (i < ride.start || i > ride.end ? "beyond " : "") +
          (off ? "alight " : "") +
          (sel ? "selected" : "") +
          '">' +
          btn(
            "bus-location",
            i,
            '<span class="station-dot"></span><span class="grow"><strong>' +
              esc(name) +
              "</strong>" +
              (label ? '<span class="node-tag">' + label + "</span>" : "") +
              "</span><time>" +
              recordedTime(ride, i) +
              "</time>" +
              icon("ChevronRight", 13),
            "node-button",
            translate(name + "，查看位置", "View " + name + " on the map"),
          ) +
          "</li>"
        );
      })
      .join("");
    const si = st.stopIdx ?? ride.start,
      ref = rideStop(ride, si);

    const detail = ride.via
      ? '<p class="via">' + icon("Waypoints", 14) + esc(ride.via) + "</p>"
      : "";
    const pickName = ref[1] ? facets.get(ref[1])?.name : null;
    const full = st.stopIdx == null;
    const boarding = english
      ? ride.meta.boardingEn || ride.meta.boarding
      : ride.meta.boarding;
    return (
      '<div class="ride-card"><div class="ride-title"><b>' +
      esc(english ? ride.meta.nameEn || ride.meta.name : ride.meta.name) +
      "</b>" +
      (ride.added
        ? badge(translate("新增试行", "New trial"), "ok")
        : ride.meta.extra
          ? badge(translate("研考增开", "Exam shuttle"), "warn")
          : badge(translate("时刻表", "Scheduled"))) +
      "</div>" +
      '<ol class="route-stops">' +
      list +
      "</ol>" +
      detail +
      (boarding ? '<p class="boarding">' + esc(boarding) + "</p>" : "") +
      (ride.arrive === null && !platformEstimate(ride)
        ? note(
            translate(
              "所选下车站没有公布到达时刻。",
              "No arrival time is published for the selected stop.",
            ),
            "Clock3",
            "soft",
          )
        : "") +
      '<div class="ride-buttons">' +
      (full
        ? btn(
            "bus-location",
            ride.start,
            icon("MapPin", 16) + translate("上车点", "Boarding stop"),
            "secondary",
          ) +
          btn(
            "bus-location",
            ride.end,
            icon("MapPin", 16) + translate("下车点", "Drop-off stop"),
            "secondary",
          )
        : pickName
          ? btn(
              "place",
              ref[1],
              translate("查看地点", "View place") + icon("ArrowRight", 15),
              "secondary",
            )
          : "") +
      "</div>" +
      tripSource(ride) +
      "</div>"
    );
  }

  function busTab() {
    const rows = getOptions(),
      r = selectedTrip(rows);
    const estimate = platformEstimate(r);
    const future = rows.filter((x) => x.depart && x.depart >= st.time);
    const untimed = rows.filter((x) => !x.depart),
      past = rows.filter((x) => x.depart && x.depart < st.time);
    const prev = st.savedPlace && facets.get(st.savedPlace.fid);
    const back = prev
      ? btn(
          "saved",
          "",
          icon("ChevronLeft", 15) +
            translate("返回 ", "Back to ") +
            esc(st.savedPlace.room || labelOf(prev)),
          "back-btn",
        )
      : "";
    let header =
      '<div class="explore-title"><h2>' +
      translate("校车查询", "Campus Shuttle") +
      "</h2>" +
      dateBadge() +
      "</div>" +
      '<div class="planner">' +
      selectStops(st.from, "from") +
      iBtn(
        "swap",
        "",
        "ArrowLeftRight",
        translate("交换出发和到达站", "Swap departure and arrival stops"),
        "swap",
      ) +
      selectStops(st.to, "to") +
      "</div>";
    const boardLink = btn(
      "board-area",
      "all",
      icon("MapPinned", 15) +
        translate("按校区看当日乘车点", "Today's boarding stops by campus") +
        icon("ChevronRight", 15),
      "plain-link journey-link",
    );
    if (back) header += '<div class="return-line">' + back + "</div>";
    const feedback = timetableFeedback();
    if (feedback) return header + feedback + boardLink;
    header +=
      '<div class="ride-summary"><span>' +
      esc(dateType()) +
      " · " +
      weekText(st.date) +
      "</span><span>" +
      (B.dates[st.date]
        ? translate(`同车可达 ${rows.length} 班`, `${rows.length} direct trips`)
        : translate("当前快照未覆盖", "Date not covered")) +
      "</span></div>";
    if (!rows.length) {
      const noDate = !B.dates[st.date],
        same = campusForStop[st.from] === campusForStop[st.to];
      const h = noDate
        ? translate(
            "当前快照无此日期",
            "This date is outside the published timetable",
          )
        : same
          ? translate("请选择不同校区", "Choose different campuses")
          : translate(
              "所选方向未列直达班车",
              "No direct shuttle in this direction",
            );
      return (
        header +
        empty(
          h,
          noDate
            ? translate(
                "暂时没有这天的数据。",
                "No timetable is available for this date.",
              )
            : same
              ? translate(
                  "请选择不同的校区。",
                  "Choose stops on different campuses.",
                )
              : "",
        ) +
        alternate() +
        boardLink
      );
    }
    const chip = (x) =>
      btn(
        "trip",
        x.key,
        esc(x.depart || translate("途经", "Via")) +
          (x.meta.extra
            ? "<sup>" + translate("加", "+") + "</sup>"
            : x.added
              ? "<sup>" + translate("新", "New") + "</sup>"
              : ""),
        "time-chip" + (r?.key === x.key ? " on" : ""),
        translate(
          "选择 " + (x.depart || "未列时刻") + " 班车",
          x.depart
            ? "Select the " + x.depart + " shuttle"
            : "Select the shuttle with no posted time",
        ),
      );
    const from = r
      ? r.depart
        ? r.depart < st.time
          ? translate("已过表列发车时刻", "Scheduled departure has passed")
          : translate("该站发车", "Departs this stop")
        : translate("本站未列时刻", "Departure time unavailable")
      : "";
    const info = r
      ? '<div class="trip-highlight"><div><small>' +
        from +
        "</small><b>" +
        (r.depart || translate("途经", "Via")) +
        "</b></div><span>" +
        icon("ArrowRight", 21) +
        "</span><div><small>" +
        (r.arrive
          ? r.meta.estimated && r.end === r.route.length - 1
            ? translate("预计到达", "Expected arrival")
            : translate("表列时刻", "Scheduled arrival")
          : estimate
            ? translate("平台估算到达", "Estimated arrival")
            : translate("到达时刻", "Arrival time")) +
        '</small><b class="' +
        (!r.arrive && !estimate ? "unknown-time" : "") +
        '">' +
        (r.arrive ||
          (estimate
            ? translate("约 ", "About ") + esc(estimate.value)
            : translate("未公布", "Unpublished"))) +
        "</b></div></div>"
      : "";
    const timeList = future.length
      ? '<div class="times">' + future.map(chip).join("") + "</div>"
      : !untimed.length
        ? note(
            translate(
              "所选时刻后没有表列发车，可展开当天早些时候的班次。",
              "No departures are scheduled after the selected time. Expand earlier trips below.",
            ),
            "Clock3",
          )
        : "";
    const unknown = untimed.length
      ? '<p class="description">' +
        translate(
          `有 ${untimed.length} 班途经此站，表中未列本站时刻。下方按始发站发车时间排列。`,
          `${untimed.length} shuttles pass this stop without a published departure time here. The times below are for the first stop.`,
        ) +
        '</p><div class="times">' +
        untimed
          .map((t) =>
            btn(
              "trip",
              t.key,
              esc(
                english
                  ? "Leaves origin at " + t.times[0]
                  : t.times[0] + " 始发",
              ),
              "time-chip unknown" + (r?.key === t.key ? " on" : ""),
            ),
          )
          .join("") +
        "</div>"
      : "";
    const ended = past.length
      ? '<details class="past" ' +
        (r?.depart && r.depart < st.time ? "open" : "") +
        "><summary>" +
        translate(
          "早于所选时刻的 " + past.length + " 班",
          past.length + " earlier trips",
        ) +
        '</summary><div class="times">' +
        past.map(chip).join("") +
        "</div></details>"
      : "";
    const tools = r
      ? '<div class="trip-tools">' +
        btn(
          "bus-location",
          r.start,
          icon("MapPin", 15) + translate("上车点", "Boarding stop"),
          "inline-action",
        ) +
        btn(
          "bus-location",
          r.end,
          icon("MapPin", 15) + translate("下车点", "Drop-off stop"),
          "inline-action",
        ) +
        btn(
          "share",
          "",
          icon("ArrowUpRight", 15) + translate("分享", "Share"),
          "inline-action",
        ) +
        "</div>"
      : "";
    const estimateNote = estimate
      ? '<div class="estimate">' +
        icon("Clock3", 14) +
        "<p>" +
        translate(
          "校方未列本站到时，平台按班次估算。",
          "This arrival time is estimated from other stops on the timetable.",
        ) +
        "</p></div>"
      : "";
    const stop = r && st.stopIdx != null ? rideStop(r, st.stopIdx) : null;
    const areaOnly =
      r && !stopInfo(r.route[r.start], r.table)[1]
        ? stopInfo(r.route[r.start], r.table)
        : null;
    const brief = stop
      ? '<div class="geo-stop-hint">' +
        icon("MapPin", 15) +
        "<span>" +
        esc(busStopDetail(stop[2])) +
        "</span></div>"
      : areaOnly
        ? '<div class="geo-stop-hint">' +
          icon("MapPin", 15) +
          "<span>" +
          esc(busStopDetail(areaOnly[2])) +
          "</span></div>"
        : "";

    const signing = r && schedule.signatures[r.table];
    const dated = signing
      ? btn(
          "notice-detail",
          signing,
          icon("FileText", 15) +
            translate(
              "当期通知与署名单位",
              "Service notice and issuing department",
            ) +
            icon("ChevronRight", 15),
          "plain-link journey-link",
        )
      : "";
    return (
      header +
      info +
      brief +
      estimateNote +
      tools +
      section(
        translate("选择发车时间", "Choose a departure time"),
        timeList + unknown + ended,
        '<span class="small-count">' +
          translate(
            future.length + " 班在此后",
            future.length + " later trips",
          ) +
          "</span>",
        "time-section",
      ) +
      (r ? rideBody(r) : "") +
      dated +
      boardLink +
      hint(
        translate(
          "此处为时刻表快照，不显示车辆实时位置。站序连线仅供了解行程。",
          "Times come from the published timetable. Route lines show the order of stops. Live vehicle positions are unavailable.",
        ),
      )
    );
  }

  return {
    openTransit,
    stopName,
    departuresAt,
    boardingMenu,
    jumpStop,
    setStop,
    busTab,
    getOptions,
    selectedTrip,
    travel,
    recordedTime,
  };
}
