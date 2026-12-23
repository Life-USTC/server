import type { Dayjs } from "dayjs";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";

// The campus week starts on Sunday, independent of the display locale.
export const sundayOfWeek = (day: Dayjs) => day.subtract(day.day(), "day");

export const getWeekStart = (date: Dayjs) => sundayOfWeek(date.startOf("day"));

export const getWeekRange = (date: Dayjs) => {
  const start = getWeekStart(date);
  return { start, endExclusive: start.add(7, "day") };
};

export const isSameWeek = (left: Dayjs, right: Dayjs) =>
  getWeekStart(left).isSame(getWeekStart(right), "day");

export const createWeekDayFormatter = (locale: string) =>
  createShanghaiDateTimeFormatter(locale, {
    weekday: "short",
    month: "2-digit",
    day: "2-digit",
  });
