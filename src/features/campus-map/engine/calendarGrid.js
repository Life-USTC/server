import { setContent } from "./content.js";
import { english, t as translate } from "./language.js";
import { projectDate } from "./places.js";
import { compactDate, weekText } from "./rules.js";
import { btn, icon } from "./ui.js";

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function calendarGrid({ st, picker }) {
  const iso = (d) => d.toISOString().slice(0, 10);
  function paintMonth(month) {
    const today = projectDate(new Date())[0],
      first = new Date(month + "-01T00:00:00Z");
    const start = (first.getUTCDay() + 6) % 7;
    const count = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const days = Array.from({ length: count }, (_, i) => {
      const key = month + "-" + String(i + 1).padStart(2, "0");
      return btn(
        "pick-day",
        key,
        String(i + 1),
        "cell" + (key === today ? " today" : ""),
        key + " " + weekText(key),
        'aria-pressed="' + (key === st.date) + '"',
      );
    }).join("");
    const times = Array.from({ length: 8 }, (_, i) => {
      const t = String(i * 3).padStart(2, "0") + ":00";
      return btn(
        "pick-hour",
        t,
        t,
        "",
        t,
        'aria-pressed="' + (t === st.time) + '"',
      );
    }).join("");
    setContent(
      picker,
      '<div class="month-title">' +
        btn(
          "month",
          "-1",
          icon("ChevronLeft", 18),
          "",
          translate("上个月", "Previous month"),
        ) +
        "<b>" +
        translate(
          month.slice(0, 4) + " 年 " + Number(month.slice(-2)) + " 月",
          monthYear.format(first),
        ) +
        "</b>" +
        btn(
          "month",
          "1",
          icon("ChevronRight", 18),
          "",
          translate("下个月", "Next month"),
        ) +
        btn("now", "", translate("现在", "Now"), "now") +
        '</div><div class="month-board" data-slot="month-grid">' +
        (english ? weekdays : [..."一二三四五六日"])
          .map((d) => "<span>" + d + "</span>")
          .join("") +
        "<i></i>".repeat(start) +
        days +
        '</div><div class="time-title">' +
        translate("北京时间", "China Standard Time") +
        " <b>" +
        compactDate(st.date) +
        " " +
        weekText(st.date) +
        " · " +
        st.time +
        '</b></div><div class="quick-hours">' +
        times +
        "</div>",
    );
  }
  return { paintMonth, iso };
}
