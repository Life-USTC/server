import type {
  ActivityCalendarEvent,
  ActivityDirectoryRow,
  NoticeActivityDirectoryRow,
} from "@/features/activities/server/directory";
import { itemState, periodText } from "@/features/agent/lib/timeline";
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
