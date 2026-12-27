import type { Dayjs } from "dayjs";

// The campus week starts on Sunday, independent of the display locale.
export const sundayOfWeek = (day: Dayjs) => day.subtract(day.day(), "day");

export const getWeekStart = (date: Dayjs) => sundayOfWeek(date.startOf("day"));
