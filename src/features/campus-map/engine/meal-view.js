import { mealSeason, mealServices, mealStatus } from "./meals.js";
import { btn, campusFull, clean, esc, icon, shortName } from "./ui.js";

const mealKey = (s) =>
  clean(s)
    .replace(/校区/g, "区")
    .replace(/一楼|1楼|1F/g, "1层")
    .replace(/二楼|2楼|2F/g, "2层")
    .replace(/学生食堂/g, "食堂");
export const findMenus = (q) =>
  mealKey(q).length < 2
    ? []
    : mealServices.filter(
        (s) =>
          !s.place &&
          [
            s.title,
            shortName[s.campus] + s.title,
            campusFull[s.campus] + s.title,
          ].some((name) => mealKey(name).includes(mealKey(q))),
      );
export function menus({ st, section, badge, dateBadge, hint, links, source }) {
  function panel(keys, subset) {
    const selected =
      subset || mealServices.filter((s) => keys.includes(s.campus));
    if (!selected.length) return "";
    const season = mealSeason(st.date),
      global = !subset && keys.length > 1;
    const toggle = "",
      status = season ? "具体档口以当期通知为准。" : "暂无当日供餐时间。";
    const content = keys
      .map((k) => {
        const items = selected.filter((s) => s.campus === k);
        if (!items.length) return "";
        const more = "";
        const list =
          items
            .map((s) => {
              const row = mealStatus(s, st.date);
              const title = s.place
                ? btn(
                    "place",
                    s.place,
                    icon("MapPin", 13) + esc(s.title),
                    "inline-action",
                    "查看" + s.title + "的位置",
                  )
                : "<span>" + esc(s.title) + "<small>仅到校区</small></span>";
              return (
                '<div class="meal-row"><div>' +
                title +
                badge(row.state, row.kind) +
                "</div>" +
                (season && row.state !== "按通知营业"
                  ? "<p>" + esc(row.detail) + "</p>"
                  : "") +
                "</div>"
              );
            })
            .join("") + more;
        return global
          ? '<details class="meal-region"><summary>' +
              campusFull[k] +
              " · " +
              items.length +
              " 项</summary>" +
              list +
              "</details>"
          : (subset ? "<h4>" + campusFull[k] + "</h4>" : "") + list;
      })
      .join("");
    return section(
      subset ? "供餐服务 · " + selected.length : "按餐厅和楼层查供餐",
      hint(status) +
        '<div class="meal-select">' +
        toggle +
        "</div>" +
        content +
        links(
          season
            ? [source(season, "当期供餐通知")]
            : [source("foodList", "校方名录")],
        ),
      dateBadge(),
      "meal-panel",
    );
  }
  return panel;
}
