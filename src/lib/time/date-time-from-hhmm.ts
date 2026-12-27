import { parseDateInput } from "@/lib/time/parse-date-input";
import {
  formatShanghaiDate,
  modernShanghaiDayStartMs,
} from "@/lib/time/shanghai-format";
import { formatTime, toMinutes } from "@/shared/lib/clock-time-format";

export function parseRequiredDateInput(value: string): Date {
  const parsed = parseDateInput(value);
  if (!(parsed instanceof Date)) {
    throw new Error("Invalid date filter");
  }
  return parsed;
}

export function isCampusClock(
  value: number | null | undefined,
): value is number {
  return (
    value != null &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2359 &&
    value % 100 < 60
  );
}

export function toDateTimeFromHHmm(baseDate: Date | null, hhmm: number | null) {
  // Unknown clocks must not become midnight or abort a whole calendar export.
  if (!baseDate || !isCampusClock(hhmm)) return null;
  const start = modernShanghaiDayStartMs(baseDate);
  if (start !== null) return new Date(start + toMinutes(hhmm) * 60_000);
  // Historical Shanghai dates need the zone rules for the requested clock time.
  return parseRequiredDateInput(
    `${formatShanghaiDate(baseDate)}T${formatTime(hhmm)}:00`,
  );
}
