import { periodText } from "@/features/agent/lib/timeline";
import {
  type CalendarWatch,
  calendarPeriod,
} from "@/features/workspace/lib/campus-calendar";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { Rfc5545Calendar } from "./ical";
import { ICAL_SITE_URL } from "./ical-event-constants";

// Keep revocable statements out of the long-lived academic KV entry. Resolve
// current watches after feed authorization and before evaluating If-None-Match.
// Deterministic source stamps keep otherwise identical exports byte-stable.
export function appendCalendarWatches(
  base: string,
  rows: readonly CalendarWatch[],
) {
  if (!rows.length) return base;
  const overlay = new Rfc5545Calendar({ timezone: APP_TIME_ZONE });
  for (const row of rows) {
    const period = calendarPeriod(row);
    if (!period) continue;
    const { start, end, allDay } = period;
    const last =
      end && allDay && !row.endDay
        ? shanghaiDayjs(new Date(+end - 1))
            .startOf("day")
            .add(1, "day")
        : end && shanghaiDayjs(end);
    const label =
      row.kind === "deadline"
        ? "截止"
        : row.kind === "service_change"
          ? "服务变动"
          : "校园活动";
    overlay.createEvent({
      id: `campus-${encodeURIComponent(row.occurrence)}@life-ustc`,
      stamp: row.approvedAt,
      lastModified: row.approvedAt,
      allDay,
      start: shanghaiDayjs(start),
      ...(last ? { end: last } : {}),
      ...(!allDay ? { timezone: APP_TIME_ZONE } : {}),
      summary: `[${label}] ${row.title}`,
      url: `${ICAL_SITE_URL}/news/${encodeURIComponent(row.publicationId)}`,
      location: row.locations.join(" · ") || undefined,
      description: periodText(row, {
        from: "开始于",
        until: "截至",
        unknown: "时间待定",
      }),
    });
  }
  const text = overlay.toString();
  const from = text.indexOf("BEGIN:VEVENT");
  if (from === -1) return base;
  const body = text.slice(from, text.lastIndexOf("END:VCALENDAR"));
  return base.replace(/END:VCALENDAR\s*$/, (end) => body + end);
}
