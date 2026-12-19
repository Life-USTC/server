import { parseDateInput } from "@/lib/time/parse-date-input";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import { formatTime } from "@/shared/lib/clock-time-format";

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
  return parseRequiredDateInput(
    `${formatShanghaiDate(baseDate)}T${formatTime(hhmm)}:00`,
  );
}
