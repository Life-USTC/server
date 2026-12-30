import { formatCampusDate } from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import { isZhLocale } from "./time-locale";

// Inputs are Shanghai local wall times, never UTC strings sliced at midnight.
export function campusRange(
  from: string,
  to: string,
  locale: string,
  reference?: string,
) {
  const start = shanghaiDayjs(from),
    end = shanghaiDayjs(to);
  const zh = isZhLocale(locale);
  const showYear =
    !reference ||
    start.year() !== end.year() ||
    start.year() !== shanghaiDayjs(reference).year();
  const date = (value: typeof start) =>
    formatCampusDate(value.toDate(), "", locale, {
      year: showYear ? "numeric" : undefined,
      month: "short",
      day: "numeric",
    });
  const first = date(start);
  const a = start.format("HH:mm"),
    b = end.format("HH:mm");
  if (start.isSame(end, "day")) return `${first} ${a}–${b}`;
  if (
    start.year() === end.year() &&
    start.add(1, "day").isSame(end, "day") &&
    end.diff(start, "hour") < 24
  )
    return `${first} ${a}–${zh ? "次日" : "next day"} ${b}`;
  const last =
    zh && start.year() === end.year()
      ? (start.month() === end.month() ? "" : `${end.month() + 1}月`) +
        end.date() +
        "日"
      : date(end);
  return `${first} ${a} ${zh ? "至" : "–"} ${last} ${b}`;
}

export function campusDayHeading(
  value: string,
  reference: string,
  locale: string,
) {
  const day = shanghaiDayjs(value),
    ref = shanghaiDayjs(reference);
  const zh = isZhLocale(locale);
  const label = formatCampusDate(day.toDate(), "", locale, {
    year: day.year() === ref.year() ? undefined : "numeric",
    month: "short",
    day: "numeric",
  });
  const weekday = formatCampusDate(day.toDate(), "", locale, {
    weekday: "short",
  });
  const offset = day.startOf("day").diff(ref.startOf("day"), "day");
  const prefix = (
    zh ? ["今天", "明天", "后天"] : ["Today", "Tomorrow", "Day after tomorrow"]
  )[offset];
  return [prefix, zh ? `${label} ${weekday}` : `${weekday}, ${label}`]
    .filter(Boolean)
    .join(" · ");
}

// Calendar cells already have a year heading. Never elide a year boundary.
export function campusDateRange(from: string, to: string, locale: string) {
  const start = shanghaiDayjs(from),
    end = shanghaiDayjs(to);
  const crossYear = start.year() !== end.year();
  const formatter = createShanghaiDateTimeFormatter(locale, {
    year: crossYear ? "numeric" : undefined,
    month: "short",
    day: "numeric",
  });
  if (end.isBefore(start)) return "";
  if (!isZhLocale(locale))
    return formatter.formatRange(start.toDate(), end.toDate());
  const first = formatter.format(start.toDate());
  if (start.isSame(end, "day")) return first;
  if (crossYear || start.month() !== end.month())
    return `${first}–${formatter.format(end.toDate())}`;
  return `${start.month() + 1}月${start.date()}–${end.date()}日`;
}
