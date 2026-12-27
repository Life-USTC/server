import { english } from "./language";
import schedule from "./services";

// All time strings are local civil time in Asia/Shanghai. No browser timezone conversion.
export const wd = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();
export const between = (d: string, a: string, b: string) =>
  !!d && d >= a && d <= b;
const dayInfo = (d: string) => schedule.calendar[d];
export const isSummer = (d: string) => !!dayInfo(d)?.summer;
export const examDay = (d: string) => !!dayInfo(d)?.exam;
export const isExam = (d: string, t: string) => {
  const start = dayInfo(d)?.examFrom;
  return !!start && t >= start;
};
export const isHoliday = (d: string) => !!dayInfo(d)?.holiday;
export const withinSnapshot = (d: string) => !!dayInfo(d);
export const toMinute = (t: string | null | undefined) =>
  t == null ? Infinity : +t.slice(0, 2) * 60 + +t.slice(-2);
const englishDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export const niceDate = (d: string) =>
  english
    ? englishDate.format(new Date(d + "T00:00:00Z"))
    : Number(d.slice(5, 7)) + " 月 " + Number(d.slice(-2)) + " 日";
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekText = (d: string) =>
  english ? weekdays[wd(d)] : "周" + "日一二三四五六"[wd(d)];
export const compactDate = (d: string) => d.slice(5).replace("-", "/");
export function onDay(d: string, t: string, from: string, to: string) {
  const dateTime = `${d}T${t}`;
  return dateTime >= from && dateTime <= to;
}
