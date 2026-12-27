import { t } from "./language";
import {
  englishMealTitle,
  localizeMeal,
  mealSeason,
  mealServices,
  mealStatus,
} from "./meals";
import type { MealService, SourceId } from "./services";
import { btn, campusFull, campusNames, clean, esc, icon } from "./ui";

const mealKey = (s: string) =>
  clean(s)
    .replace(/校区/g, "区")
    .replace(/一楼|1楼|1F/g, "1层")
    .replace(/二楼|2楼|2F/g, "2层")
    .replace(/学生食堂/g, "食堂");
export function findMenus(q: string) {
  const query = mealKey(q);
  if (query.length < 2) return [];
  return mealServices.filter((s) => {
    if (s.place) return false;
    const names = [s.title, englishMealTitle(s.title)];
    const campuses = ["", ...campusNames(s.campus)];
    return campuses.some((campus) =>
      names.some((name) => mealKey(campus + name).includes(query)),
    );
  });
}

type MealPanelOptions = {
  st: { date: string };
  section: (
    title: string,
    body: string,
    extra?: string,
    klass?: string,
  ) => string;
  badge: (text: string, cls?: string) => string;
  dateBadge: () => string;
  hint: (text: string, more?: string) => string;
  links: (anchors: string[]) => string;
  source: (id: SourceId, title: string) => string;
};

export function menus({
  st,
  section,
  badge,
  dateBadge,
  hint,
  links,
  source,
}: MealPanelOptions) {
  function panel(keys: readonly string[], subset?: readonly MealService[]) {
    const selected =
      subset || mealServices.filter((s) => keys.includes(s.campus));
    if (!selected.length) return "";
    const season = mealSeason(st.date),
      global = !subset && keys.length > 1;
    const status = season
      ? t(
          "具体档口以当期通知为准。",
          "Check the current notice for individual counters.",
        )
      : t(
          "暂无当日供餐时间。",
          "No serving hours are published for this date.",
        );
    const content = keys
      .map((k) => {
        const items = selected.filter((s) => s.campus === k);
        if (!items.length) return "";
        const list = items
          .map((s) => {
            const row = mealStatus(s, st.date);
            const { title: name, state, detail } = localizeMeal(row);
            const title = s.place
              ? btn(
                  "place",
                  s.place,
                  icon("MapPin", 13) + esc(name),
                  "inline-action",
                  t(`查看${name}的位置`, `Locate ${name}`),
                )
              : "<span>" +
                esc(name) +
                "<small>" +
                t("仅到校区", "Campus location only") +
                "</small></span>";
            return (
              '<div class="meal-row"><div>' +
              title +
              badge(state, row.kind) +
              "</div>" +
              (season && row.state !== "按通知营业"
                ? `<p>${esc(detail)}</p>`
                : "") +
              "</div>"
            );
          })
          .join("");
        return global
          ? '<details class="meal-region"><summary>' +
              esc(campusFull[k]) +
              " · " +
              items.length +
              t(" 项", items.length === 1 ? " place" : " places") +
              "</summary>" +
              list +
              "</details>"
          : (subset ? `<h4>${esc(campusFull[k])}</h4>` : "") + list;
      })
      .join("");
    return section(
      subset
        ? t("供餐服务 · ", "Dining services · ") + selected.length
        : t("按餐厅和楼层查供餐", "Dining hours by location and floor"),
      hint(status) +
        '<div class="meal-select"></div>' +
        content +
        links(
          season
            ? [source(season, t("当期供餐通知", "Current dining notice"))]
            : [
                source(
                  "foodList",
                  t("校方名录", "University dining directory"),
                ),
              ],
        ),
      dateBadge(),
      "meal-panel",
    );
  }
  return panel;
}
