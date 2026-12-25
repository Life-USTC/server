import { setContent } from "./content.js";
import { projectDate } from "./places.js";
import { compactDate, weekText } from "./rules.js";
import { btn, icon } from "./ui.js";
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
        btn("month", "-1", icon("ChevronLeft", 18), "", "上个月") +
        "<b>" +
        month.slice(0, 4) +
        " 年 " +
        Number(month.slice(-2)) +
        " 月</b>" +
        btn("month", "1", icon("ChevronRight", 18), "", "下个月") +
        btn("now", "", "现在", "now") +
        '</div><div class="month-board" data-slot="month-grid">' +
        [..."一二三四五六日"].map((d) => "<span>" + d + "</span>").join("") +
        "<i></i>".repeat(start) +
        days +
        '</div><div class="time-title">北京时间 <b>' +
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
