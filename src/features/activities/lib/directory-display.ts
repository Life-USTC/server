import type {
  ActivityCalendarEvent,
  ActivityDirectoryRow,
  NoticeActivityDirectoryRow,
} from "@/features/activities/server/directory";
import { itemState, periodText } from "@/features/agent/lib/timeline";
import {
  youngClockTime,
  youngDateRange,
  youngDateTime,
} from "@/features/young/lib/young-event-display";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";
import { activityDirectoryCopy } from "./directory-copy";

export function activityRowId(
  row: ActivityDirectoryRow | ActivityCalendarEvent,
) {
  return "activityId" in row ? row.activityId : row.youngId;
}

export function activityRowSource(
  row: ActivityDirectoryRow | ActivityCalendarEvent,
) {
  return "activityId" in row ? "notice" : "young";
}

type Times = { startAt: string | null; endAt: string | null };

export function activityCardTime(
  event: Times | NoticeActivityDirectoryRow,
  locale: string,
  labels: { startsAt: string; endsAt: string },
  condensed = false,
) {
  if ("startDay" in event && (event.startDay || event.endDay))
    return condensed
      ? noticeClockLabel(event, locale)
      : noticeActivityTime(event, locale);

  const { startAt, endAt } = event;
  if (!condensed || !startAt)
    return youngDateRange(startAt, endAt, labels, locale);
  const first = youngClockTime(startAt);
  if (!endAt) return first;
  const sameDate =
    youngDateTime(startAt)?.slice(0, 10) === youngDateTime(endAt)?.slice(0, 10);
  return sameDate
    ? `${first}–${youngClockTime(endAt)}`
    : youngDateRange(startAt, endAt, labels, locale);
}

export function noticePeriod(row: NoticeActivityDirectoryRow) {
  return {
    startsAt: row.startAt ? new Date(row.startAt) : null,
    endsAt: row.endAt ? new Date(row.endAt) : null,
    startDay: row.startDay,
    endDay: row.endDay,
  };
}

export function noticeActivityTime(
  row: NoticeActivityDirectoryRow,
  locale: string,
) {
  return periodText(noticePeriod(row), activityDirectoryCopy(locale).period);
}

export function noticeActivityState(
  row: NoticeActivityDirectoryRow,
  now: number,
) {
  return itemState({ ...noticePeriod(row), change: row.change }, new Date(now));
}

export function noticeActivityDays(row: NoticeActivityDirectoryRow) {
  const { startsAt, endsAt, endDay } = noticePeriod(row);
  const start = startsAt ? formatShanghaiDate(startsAt) : null;
  const end = endsAt
    ? formatShanghaiDate(new Date(+endsAt - (endDay ? 1 : 0)))
    : null;
  return { start, end, crossesDay: Boolean(start && end && start !== end) };
}

export function noticeClockLabel(
  row: NoticeActivityDirectoryRow,
  locale: string,
) {
  const { startsAt, endsAt, startDay, endDay } = noticePeriod(row);
  const copy = activityDirectoryCopy(locale);
  if (noticeActivityDays(row).crossesDay)
    return noticeActivityTime(row, locale);
  if (!startsAt || startDay) {
    return endsAt && !endDay
      ? `${copy.period.until} ${formatShanghaiTime(endsAt)}`
      : copy.timeUnspecified;
  }
  const starts = formatShanghaiTime(startsAt);
  return endsAt && !endDay ? `${starts}–${formatShanghaiTime(endsAt)}` : starts;
}
