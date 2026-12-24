import { feederOptions } from "./feeders.js";
import { platformEstimate } from "./platform.js";
import {
  boardingReferences,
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
        ? feederOptions.map((name) => [name, name + "地铁站"])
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
      (target === "from" ? "出发" : "到达") +
      '</span><select id="' +
      target +
      '" aria-label="' +
      (target === "from" ? "出发校车站" : "到达校车站") +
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
  const stopName = (id) => datedLabel(B, st.date, id);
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
            via: route.map((k) => routeLabel(k, t.table)).join(" → "),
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
          : "今日已结束"
        : B.trips[o.key].times[0] + " 始发";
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
        (B.dates[st.date] ? "本站当日无出发班次" : "当天时刻表尚未收录")) +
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
      toast("仅标出园区方位，未收录校内三维建筑。");
    }
    return ref ? "focus" : "reset";
  }
  function recordedTime(ride, index) {
    if (!ride.times[index] && index === ride.end) {
      const info = platformEstimate(ride);
      if (info) return "约 " + info.value;
    }
    if (!ride.times[index])
      return index === ride.route.length - 1 ? "未列到时" : "途经 · 未列时刻";
    if (index === ride.route.length - 1 && ride.meta.estimated)
      return "约 " + ride.times[index];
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
      url(sourceUrl, "当期时刻表", "source"),
      url(`/catalog/bus?${q}`, "完整时刻表", "source"),
      schedule.adjustments[src]
        ? source(schedule.adjustments[src], "调整通知")
        : "",
    ]);
  }
  function rideBody(ride) {
    const list = ride.route
      .map((id, i) => {
        const name = routeLabel(id, ride.table);
        const on = i === ride.start,
          off = i === ride.end;
        const sel = i === st.stopIdx;
        const label = on
          ? "上车"
          : off
            ? "下车"
            : i > ride.start && i < ride.end
              ? "途经"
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
            name + "，查看位置",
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
    return (
      '<div class="ride-card"><div class="ride-title"><b>' +
      esc(ride.meta.name) +
      "</b>" +
      (ride.added
        ? badge("新增试行", "ok")
        : ride.meta.extra
          ? badge("研考增开", "warn")
          : badge("时刻表")) +
      "</div>" +
      '<ol class="route-stops">' +
      list +
      "</ol>" +
      detail +
      (ride.meta.boarding
        ? '<p class="boarding">' + esc(ride.meta.boarding) + "</p>"
        : "") +
      (ride.arrive === null && !platformEstimate(ride)
        ? note("所选下车站没有公布到达时刻。", "Clock3", "soft")
        : "") +
      '<div class="ride-buttons">' +
      (full
        ? btn(
            "bus-location",
            ride.start,
            icon("MapPin", 16) + "上车点",
            "secondary",
          ) +
          btn(
            "bus-location",
            ride.end,
            icon("MapPin", 16) + "下车点",
            "secondary",
          )
        : pickName
          ? btn(
              "place",
              ref[1],
              "查看地点" + icon("ArrowRight", 15),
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
            "返回 " +
            esc(st.savedPlace.room || labelOf(prev)),
          "back-btn",
        )
      : "";
    let header =
      '<div class="explore-title"><h2>校车查询</h2>' +
      dateBadge() +
      "</div>" +
      '<div class="planner">' +
      selectStops(st.from, "from") +
      iBtn("swap", "", "ArrowLeftRight", "交换出发和到达站", "swap") +
      selectStops(st.to, "to") +
      "</div>";
    const boardLink = btn(
      "board-area",
      "all",
      icon("MapPinned", 15) + "按校区看当日乘车点" + icon("ChevronRight", 15),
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
      (B.dates[st.date] ? `同车可达 ${rows.length} 班` : "当前快照未覆盖") +
      "</span></div>";
    if (!rows.length) {
      const noDate = !B.dates[st.date],
        same = campusForStop[st.from] === campusForStop[st.to];
      const h = noDate
        ? "当前快照无此日期"
        : same
          ? "请选择不同校区"
          : "所选方向未列直达班车";
      return (
        header +
        empty(
          h,
          noDate ? "暂时没有这天的数据。" : same ? "请选择不同的校区。" : "",
        ) +
        alternate() +
        boardLink
      );
    }
    const chip = (x) =>
      btn(
        "trip",
        x.key,
        esc(x.depart || "途经") +
          (x.meta.extra ? "<sup>加</sup>" : x.added ? "<sup>新</sup>" : ""),
        "time-chip" + (r?.key === x.key ? " on" : ""),
        "选择 " + (x.depart || "未列时刻") + " 班车",
      );
    const from = r
      ? r.depart
        ? r.depart < st.time
          ? "已过表列发车时刻"
          : "该站发车"
        : "本站未列时刻"
      : "";
    const info = r
      ? '<div class="trip-highlight"><div><small>' +
        from +
        "</small><b>" +
        (r.depart || "途经") +
        "</b></div><span>" +
        icon("ArrowRight", 21) +
        "</span><div><small>" +
        (r.arrive
          ? r.meta.estimated && r.end === r.route.length - 1
            ? "预计到达"
            : "表列时刻"
          : estimate
            ? "平台估算到达"
            : "到达时刻") +
        '</small><b class="' +
        (!r.arrive && !estimate ? "unknown-time" : "") +
        '">' +
        (r.arrive || (estimate ? "约 " + esc(estimate.value) : "未公布")) +
        "</b></div></div>"
      : "";
    const timeList = future.length
      ? '<div class="times">' + future.map(chip).join("") + "</div>"
      : !untimed.length
        ? note("所选时刻后没有表列发车，可展开当天早些时候的班次。", "Clock3")
        : "";
    const unknown = untimed.length
      ? '<p class="description">有 ' +
        untimed.length +
        ' 班途经此站，表中未列本站时刻。下方按始发站发车时间排列。</p><div class="times">' +
        untimed
          .map((t) =>
            btn(
              "trip",
              t.key,
              esc(t.times[0]) + " 始发",
              "time-chip unknown" + (r?.key === t.key ? " on" : ""),
            ),
          )
          .join("") +
        "</div>"
      : "";
    const ended = past.length
      ? '<details class="past" ' +
        (r?.depart && r.depart < st.time ? "open" : "") +
        "><summary>早于所选时刻的 " +
        past.length +
        ' 班</summary><div class="times">' +
        past.map(chip).join("") +
        "</div></details>"
      : "";
    const tools = r
      ? '<div class="trip-tools">' +
        btn(
          "bus-location",
          r.start,
          icon("MapPin", 15) + "上车点",
          "inline-action",
        ) +
        btn(
          "bus-location",
          r.end,
          icon("MapPin", 15) + "下车点",
          "inline-action",
        ) +
        btn("share", "", icon("ArrowUpRight", 15) + "分享", "inline-action") +
        "</div>"
      : "";
    const estimateNote = estimate
      ? '<div class="estimate">' +
        icon("Clock3", 14) +
        "<p>校方未列本站到时，平台按班次估算。</p></div>"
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
        esc(stop[2]) +
        "</span></div>"
      : areaOnly
        ? '<div class="geo-stop-hint">' +
          icon("MapPin", 15) +
          "<span>" +
          esc(areaOnly[2]) +
          "</span></div>"
        : "";

    const signing = r && schedule.signatures[r.table];
    const dated = signing
      ? btn(
          "notice-detail",
          signing,
          icon("FileText", 15) +
            "当期通知与署名单位" +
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
        "选择发车时间",
        timeList + unknown + ended,
        '<span class="small-count">' + future.length + " 班在此后</span>",
        "time-section",
      ) +
      (r ? rideBody(r) : "") +
      dated +
      boardLink +
      hint("此处为时刻表快照，不显示车辆实时位置。站序连线仅供了解行程。")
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
