import { inScope as areasForScope } from "./discover.js";
import { levelNumber, profileLevel } from "./levels.js";
import {
  happeningAt,
  localStories,
  placeForStory,
  publishedBy,
} from "./places.js";
import {
  areaOrder,
  attr,
  btn,
  campusFull,
  catIcon,
  clean,
  esc,
  icon,
  labelOf,
  shortName,
  url,
} from "./ui.js";

const publicationLink = (a) =>
  a.external ? a.url : "/news/" + encodeURIComponent(a.id);
const topicIcon = {
  校史: "Landmark",
  教学: "GraduationCap",
  建设: "Building2",
  文体: "Origami",
  服务: "Store",
};
const dates = (start, end) =>
  start.replaceAll("-", "/") +
  " – " +
  (start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end).replaceAll(
    "-",
    "/",
  );
export function stories({
  db,
  st,
  news,
  related,
  facets,
  byRoom,
  section,
  hint,
  badge,
  source,
  links,
  featureRow,
  select,
  render,
  noticeCard,
  noticesOf,
  notices,
  dateBadge,
  empty,
}) {
  const topics = ["全部", "文体", "教学", "服务", "建设", "校史"];
  const label = (k) => labelOf(facets.get(k));
  const inScope = () => areasForScope(st.scope);
  const items = () => localStories(db, inScope(), st.date, st.topic);
  const within = new Map();
  for (const f of facets.values())
    if (
      f.parent &&
      (f.kind === "counter" || facets.get(f.parent)?.restaurants)
    ) {
      if (!within.has(f.parent)) within.set(f.parent, []);
      within.get(f.parent).push(f.id);
    }
  const tagged = (f, room = "") =>
    [
      ...new Set(
        [f.id, ...(within.get(f.id) || [])].flatMap(
          (k) => related.get(k) || [],
        ),
      ),
    ]
      .sort((a, b) => b.published.localeCompare(a.published))
      .filter((a) => publishedBy(a, st.date))
      .sort((a, b) =>
        room
          ? Number(b.rooms.includes(room)) - Number(a.rooms.includes(room))
          : 0,
      );
  const matches = (q) =>
    db.news.filter(
      (a) =>
        publishedBy(a, st.date) &&
        [
          a.title,
          a.kind,
          a.summary,
          ...a.rooms,
          ...Object.values(a.at || {}),
        ].some((x) => clean(x).includes(clean(q))),
    );
  const names = (a) =>
    [
      ...new Set(
        a.places
          .map((k) => shortName[facets.get(k).campus])
          .concat((a.regions || []).map((k) => shortName[k])),
      ),
    ].join("、");
  const safeKind = (type) => topicIcon[type] || "FileText";
  function storySummary(a, place = "", dense = false) {
    const id =
        (place &&
          (a.places.includes(place)
            ? place
            : a.places.find((x) => facets.get(x)?.parent === place))) ||
        placeForStory(
          a,
          st.date,
          inScope().length === 1
            ? a.places.find((k) => facets.get(k).campus === st.campus)
            : "",
          inScope().length === 1 ? st.campus : "",
          db,
        ),
      f = facets.get(id);
    const runs = a.runs?.find((r) => r[0] === id);
    const where =
      place && place !== id
        ? label(id)
        : place
          ? a.rooms
              .filter((code) => byRoom.get(clean(code))?.fid === id)
              .join("、") || (a.places.length > 1 ? names(a) : a.kind)
          : a.places.length > 1
            ? names(a) + " · " + a.places.length + " 处"
            : label(id);
    const key = a.id + "|" + id;
    return btn(
      "story",
      key,
      '<span class="news-symbol t-' +
        attr(a.kind) +
        '">' +
        icon(safeKind(a.kind), 17) +
        '</span><span class="grow"><span class="news-caption">' +
        esc(where) +
        "<span> · " +
        a.published +
        "</span></span><strong>" +
        esc(a.title) +
        "</strong>" +
        (!dense && runs
          ? '<span class="news-excerpt">' +
            dates(runs[1], runs[2]) +
            " · " +
            esc(runs[3]) +
            "</span>"
          : "") +
        "</span>" +
        icon("ChevronRight", 15),
      "news-row",
      "查看" + a.title + " · " + f.name,
    );
  }
  function dateEvents(f) {
    return tagged(f)
      .flatMap((a) =>
        (a.runs || [])
          .filter(([k]) => k === f.id)
          .map(([id, start, end, where]) => {
            const active = !!happeningAt(a, st.date, id);
            return (
              '<div class="tour-notice"><div class="status-line"><strong>' +
              esc(a.title) +
              "</strong>" +
              badge(
                active ? "展期内" : st.date < start ? "尚未开展" : "展期结束",
                active ? "ok" : "neutral",
              ) +
              "</div><p>" +
              dates(start, end) +
              " · " +
              esc(where) +
              "</p>" +
              btn(
                "story",
                a.id + "|" + id,
                icon("MapPin", 14) + "查看两站展期",
                "inline-action",
              ) +
              "</div>"
            );
          }),
      )
      .join("");
  }
  function featureStory() {
    const eligible = localStories(db, inScope(), st.date, "全部");
    const live = eligible.find((a) =>
      a.runs?.some(
        ([k, start, end]) =>
          inScope().includes(facets.get(k).campus) &&
          start <= st.date &&
          st.date <= end,
      ),
    );
    const a = live || eligible.find((a) => a.kind === "文体") || eligible[0];
    if (!a) return "";
    const local = a.places.find((k) =>
      inScope().includes(facets.get(k).campus),
    );
    if (!local) return "";
    const id = placeForStory(
      a,
      st.date,
      inScope().length === 1 ? local : "",
      inScope().length === 1 ? st.campus : "",
      db,
    );
    const r = happeningAt(a, st.date, id);
    const title = r
      ? label(id) + " · 展至 " + r[2].slice(5).replace("-", "/")
      : "发生在" + label(id);
    return btn(
      "story",
      a.id + "|" + id,
      '<span class="front-icon">' +
        icon(r ? "Origami" : safeKind(a.kind), 22) +
        '</span><span class="grow"><small>' +
        esc(title) +
        "</small><strong>" +
        esc(a.title) +
        "</strong></span>" +
        icon("ArrowRight", 16),
      "news-feature",
    );
  }
  function displayFeed() {
    const selected = inScope(),
      regional = selected.length === 1,
      reading = st.newsFilter === "stories",
      found = items();
    const show = (n) => n.campuses.some((k) => selected.includes(k));
    const active = noticesOf(null).filter(show),
      older = notices
        .filter((n) => show(n) && !active.includes(n))
        .sort((a, b) => b.start.localeCompare(a.start));
    const heading =
      '<div class="explore-title"><h2>校园动态</h2>' + dateBadge() + "</div>";
    const tabs =
      '<div class="news-tabs" role="group" aria-label="查看内容">' +
      [
        ["stories", "地点新闻"],
        ["effects", "开放与通行"],
      ]
        .map(([key, title]) =>
          btn(
            "feed",
            key,
            title +
              (key === "effects" && active.length
                ? "<b>" + active.length + "</b>"
                : ""),
            "feed-tab" + (key === st.newsFilter ? " on" : ""),
            "",
            'aria-pressed="' + (key === st.newsFilter) + '"',
          ),
        )
        .join("") +
      "</div>";
    const listing =
      '<div class="news-scopes"><label for="news-campus">' +
      icon("MapPin", 15) +
      '地图范围</label><select id="news-campus" aria-label="动态校区">' +
      [
        ["all", "全部校区"],
        ["city", "市区六区"],
        ["core", "东中西与北区"],
        ...areaOrder.map((k) => [k, campusFull[k]]),
      ]
        .map(
          ([k, v]) =>
            '<option value="' +
            k +
            '" ' +
            (st.scope === k ? "selected" : "") +
            ">" +
            v +
            "</option>",
        )
        .join("") +
      "</select>" +
      icon("ChevronDown", 14) +
      "</div>";
    const head = heading + tabs + listing;
    if (!reading)
      return (
        head +
        section(
          "所选时间适用",
          active.length
            ? active.map((n) => noticeCard(n)).join("")
            : hint("没有匹配的通知，具体开放时间请查看地点说明。"),
          badge(active.length + " 条", "ok"),
        ) +
        section(
          "其他日期",
          older.length
            ? older.map((n) => noticeCard(n)).join("")
            : hint("此范围尚无其他已核实通知。"),
        )
      );
    const chips =
      '<div class="topics">' +
      topics
        .map((t) =>
          btn(
            "topic",
            t,
            t,
            "topic" + (t === st.topic ? " on" : ""),
            "",
            'aria-pressed="' + (st.topic === t) + '"',
          ),
        )
        .join("") +
      "</div>";
    return (
      head +
      chips +
      '<div class="news-meta">' +
      esc(st.date) +
      " 及以前" +
      " · 已关联 " +
      found.length +
      " 篇</div>" +
      (found.length
        ? found.map((a) => storySummary(a)).join("")
        : empty("暂无已关联报道", "可更换校区、日期或主题。")) +
      links([url("/news", "平台全部新闻", "source")])
    );
  }
  function profile(f, showList = true) {
    const v = db.profiles[f.id],
      list = tagged(f, st.room),
      focus = st.room ? list.find((a) => a.rooms.includes(st.room)) : null;
    const body =
      v && showList
        ? '<div class="place-info"><p>' +
          esc(v.description) +
          "</p>" +
          (v.list.length
            ? '<div class="profile-floors">' +
              v.list
                .map((s) => {
                  const [t, b] = s.split("｜");
                  const n = levelNumber(t);
                  const on = st.floor === n,
                    button = profileLevel(db, f, n)
                      ? btn(
                          "level",
                          n,
                          esc(t) + icon("Locate", 12),
                          "level-link" + (on ? " selected" : ""),
                          "显示第 " + n + " 层",
                          'aria-pressed="' + on + '"',
                        )
                      : "<b>" + esc(t) + "</b>";
                  return "<div>" + button + "<span>" + esc(b) + "</span></div>";
                })
                .join("") +
              "</div>"
            : "") +
          "</div>"
        : "";
    return (
      (body || "") + (focus && showList ? storySummary(focus, f.id, true) : "")
    );
  }
  function relatedStories(f) {
    const list = tagged(f, st.room);
    if (!list.length) return "";
    const exact = st.room ? list.filter((a) => a.rooms.includes(st.room)) : [];
    const surrounding = list.filter((x) => !exact.includes(x));
    const key = st.room ? "这栋楼的动态" : "发生在这里";
    const cluster = (title, rows) =>
      rows.length
        ? section(
            title,
            rows.map((a) => storySummary(a, f.id, true)).join(""),
            badge(rows.length + " 篇"),
            "place-stories",
          )
        : "";
    return (
      '<div id="at-place">' +
      cluster("这间教室的动态", exact) +
      cluster(key, surrounding) +
      "</div>"
    );
  }
  function jumpLinks(f) {
    const ids = db.profiles[f.id]?.links || [];
    return ids.length
      ? section(
          "相关地点",
          '<div class="neighbors">' +
            ids
              .map((id) =>
                btn(
                  "place",
                  id,
                  icon(catIcon(facets.get(id).cat), 14) + esc(label(id)),
                  "neighbor",
                ),
              )
              .join("") +
            "</div>",
        )
      : "";
  }
  function newsroom(a, f) {
    const currentRun = happeningAt(a, st.date);
    const src = links([
      !a.external && url(publicationLink(a), "在平台阅读", "source"),
      url(a.url, "来源原文", "source"),
    ]);
    const line =
      '<div class="crumb">' +
      btn("go-back", "", icon("ChevronLeft", 14) + "返回", "back-btn") +
      btn(
        "share",
        "",
        icon("SquareArrowOutUpRight", 14) + "分享动态",
        "inline-action",
      ) +
      "</div>";
    const text =
      '<div class="article-focus"><h2>' +
      esc(a.title) +
      '</h2><span class="article-byline">' +
      esc(a.source) +
      " · " +
      a.published +
      " 发布</span><p>" +
      esc(a.summary) +
      "</p>" +
      src +
      "</div>";
    const inside = a.rooms
      .map((code) =>
        btn(
          "room",
          code,
          icon("GraduationCap", 15) + esc(code) + icon("ArrowUpRight", 13),
          "neighbor",
        ),
      )
      .join("");
    const campuses = Array.from(
      new Set(a.places.map((k) => facets.get(k).campus)),
    );
    const multi = a.places.length > 1;
    const browse = multi
      ? '<div class="article-scopes">' +
        btn(
          "story-spread",
          "all",
          icon("Map", 15) + "同图看 " + a.places.length + " 处",
          "chip" + (st.spread === "all" ? " on" : ""),
        ) +
        (campuses.length > 1
          ? campuses
              .map((k) =>
                btn(
                  "story-spread",
                  k,
                  shortName[k] +
                    " " +
                    a.places.filter((id) => facets.get(id).campus === k).length,
                  "chip" + (st.spread === k ? " on" : ""),
                ),
              )
              .join("")
          : "") +
        "</div>"
      : "";
    const ids =
      st.spread && st.spread !== "all"
        ? a.places.filter((id) => facets.get(id).campus === st.spread)
        : a.places;
    const rows = ids
      .map((id) => {
        const g = facets.get(id),
          r = a.runs?.find((x) => x[0] === id),
          chosen = id === f.id;
        const status = r
          ? currentRun === r
            ? "展期内"
            : st.date < r[1]
              ? "未开始"
              : "已结束"
          : "";
        const detail = r
          ? dates(r[1], r[2]) + " · " + r[3]
          : campusFull[g.campus] +
            (a.at?.[id]
              ? " · " + a.at[id]
              : g.match === "reference"
                ? " · 方位待核"
                : "");
        const order = multi
          ? "<b>" + String(a.places.indexOf(id) + 1) + "</b>"
          : icon("MapPin", 17);
        return btn(
          "story-point",
          id,
          '<span class="story-pin">' +
            order +
            '</span><span class="grow"><strong>' +
            esc(g.name) +
            "</strong><small>" +
            esc(detail) +
            "</small></span>" +
            (r
              ? badge(status, currentRun === r ? "ok" : "neutral")
              : chosen
                ? icon("Check", 14)
                : ""),
          "result story-point" + (chosen ? " on" : ""),
          "在地图上定位" + g.name,
          'aria-pressed="' + chosen + '"',
        );
      })
      .join("");
    const area = (a.regions || [])
      .map((k) =>
        btn(
          "campus",
          k,
          icon("Map", 14) + esc(campusFull[k]) + " · 仅关联到校区",
          "inline-action",
        ),
      )
      .join("");
    const journeys = (a.journeys || [])
      .map(([name, from, to]) =>
        btn(
          "boarding",
          JSON.stringify([from, to]),
          icon("BusFront", 15) +
            "查" +
            esc(name) +
            "的班次" +
            icon("ArrowRight", 14),
          "plain-link journey-link",
        ),
      )
      .join("");
    const actions = a.dining
      ? btn(
          "meal-day",
          a.dining,
          icon("Utensils", 15) + "查看当期各餐厅安排" + icon("ArrowRight", 14),
          "plain-link journey-link",
        )
      : journeys
        ? '<div class="article-rides">' + journeys + "</div>"
        : "";
    const future =
      a.published > st.date
        ? '<div class="future-story">这篇报道发表于当前查看日期之后，未用于推断当日安排。</div>'
        : "";
    const selected = a.at?.[f.id]
      ? '<p class="story-address">' +
        icon("MapPin", 15) +
        "<span>" +
        esc(label(f.id)) +
        " · " +
        esc(a.at[f.id]) +
        "</span></p>"
      : "";
    return (
      line +
      text +
      future +
      actions +
      (!st.spread ? selected : "") +
      section(
        a.runs ? "分站展期" : "报道中的地点",
        browse +
          rows +
          area +
          (inside ? '<div class="neighbors">' + inside + "</div>" : ""),
      ) +
      btn(
        "place",
        f.id,
        "查看" + esc(label(f.id)) + "详情" + icon("ArrowRight", 16),
        "primary wide",
      ) +
      (a.runs ? hint("展期不代表此时开馆。请到地点详情核对服务时间。") : "") +
      (tagged(f).length > 1
        ? section(
            "同一地点的其他动态",
            tagged(f)
              .filter((i) => i.id !== a.id)
              .slice(0, 3)
              .map((i) => storySummary(i, f.id))
              .join(""),
          )
        : "")
    );
  }
  function newsIds() {
    if (st.story)
      return new Set(
        (news.get(st.story)?.places || []).filter(
          (id) =>
            !st.spread ||
            st.spread === "all" ||
            facets.get(id).campus === st.spread,
        ),
      );
    if (st.newsFilter === "effects")
      return new Set(
        noticesOf(null)
          .filter((n) => n.campuses.some((k) => inScope().includes(k)))
          .flatMap((n) => n.ids),
      );
    return new Set(
      items().flatMap((a) =>
        a.places.filter((id) => inScope().includes(facets.get(id).campus)),
      ),
    );
  }
  return {
    tagged,
    items,
    displayFeed,
    matches,
    profile,
    relatedStories,
    jumpLinks,
    featureStory,
    newsroom,
    storySummary,
    newsIds,
    dateEvents,
    topics,
  };
}
