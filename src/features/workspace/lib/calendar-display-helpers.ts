import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { formatTime } from "@/shared/lib/clock-time-format";

export function timeSortValue(value: Date | string | null | undefined) {
  if (!value) return 2400;
  const date = shanghaiDayjs(value);
  if (!date.isValid()) return 2400;
  return date.hour() * 100 + date.minute();
}

export function compactDetail(
  value: string | null | undefined,
  maxLength = 80,
) {
  const normalized = value?.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  return normalized.length > maxLength
    ? `${normalized.slice(0, maxLength - 1)}…`
    : normalized;
}

export function calendarEventParts(
  parts: Array<string | number | null | undefined>,
) {
  return parts
    .map((part) => String(part ?? "").trim())
    .filter((part) => part.length > 0)
    .join(" · ");
}

export function calendarTimeRange(
  startTime: number | null | undefined,
  endTime: number | null | undefined,
) {
  const start = formatTime(startTime, "");
  const end = formatTime(endTime, "");
  if (start && end) return `${start}-${end}`;
  return start || end;
}
