import { endOfMonth, getDayOfWeek, parseDate } from "@internationalized/date";
import { setContent } from "./content";
import { english, t as translate } from "./language";
import { projectDate } from "./places";
import { compactDate, weekText } from "./rules";
import { btn, icon } from "./ui";

type CalendarSelection = {
  date: string;
  time: string;
};

const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function shiftDate(date: string, amount: number, unit: "days" | "months") {
  // ISO year zero is accepted by the URL, but parseDate normalizes it to year 1.
  if (date.startsWith("0000-")) {
    const value = new Date(`${date}T00:00:00Z`);
    if (unit === "days") value.setUTCDate(value.getUTCDate() + amount);
    else value.setUTCMonth(value.getUTCMonth() + amount);
    const next = value.toISOString();
    return /^\d{4}-/.test(next) ? next.slice(0, 10) : date;
  }
  return parseDate(date)
    .add({ [unit]: amount })
    .toString();
}

export function shiftCalendarDay(date: string, offset: number) {
  return shiftDate(date, offset, "days");
}

export function shiftCalendarMonth(month: string, offset: number) {
  return shiftDate(`${month}-01`, offset, "months").slice(0, 7);
}

function monthLayout(month: string, first: Date) {
  if (month.startsWith("0000-")) {
    const last = new Date(first);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    return { start: (first.getUTCDay() + 6) % 7, count: last.getUTCDate() };
  }
  const date = parseDate(`${month}-01`);
  return {
    start: getDayOfWeek(date, "en-US", "mon"),
    count: endOfMonth(date).day,
  };
}

export function calendarGrid({
  st,
  picker,
}: {
  st: CalendarSelection;
  picker: HTMLElement;
}) {
  function paintMonth(month: string) {
    const today = projectDate(new Date())[0],
      first = new Date(`${month}-01T00:00:00Z`);
    const { start, count } = monthLayout(month, first);
    const days = Array.from({ length: count }, (_, i) => {
      const key = `${month}-${String(i + 1).padStart(2, "0")}`;
      return btn(
        "pick-day",
        key,
        String(i + 1),
        `cell${key === today ? " today" : ""}`,
        `${key} ${weekText(key)}`,
        `aria-pressed="${key === st.date}"`,
      );
    }).join("");
    const times = Array.from({ length: 8 }, (_, i) => {
      const t = `${String(i * 3).padStart(2, "0")}:00`;
      return btn("pick-hour", t, t, "", t, `aria-pressed="${t === st.time}"`);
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
          `${month.slice(0, 4)} 年 ${Number(month.slice(-2))} 月`,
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
          .map((d) => `<span>${d}</span>`)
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
  return { paintMonth };
}
