import { formatCampusDate } from "@/lib/time/campus-date";
import {
  formatShanghaiDate,
  formatShanghaiTime,
} from "@/lib/time/shanghai-format";

type Schedule = {
  startAt: string | null;
  endAt: string | null;
  startDay?: boolean;
  endDay?: boolean;
};

type Labels = { startsAt: string; endsAt: string };

function date(value: Date, locale: string, showYear = true) {
  return formatCampusDate(value, "", locale, {
    year: showYear ? "numeric" : undefined,
    month: "short",
    day: "numeric",
  });
}

function time(value: Date, dayOnly: boolean) {
  return dayOnly ? "" : formatShanghaiTime(value);
}

/** Render schedules with one compact, consistent shape. */
export function activityListTime(
  { startAt, endAt, startDay = false, endDay = false }: Schedule,
  locale: string,
  _labels: Labels,
) {
  const start = startAt ? new Date(startAt) : null;
  const end = endAt ? new Date(Date.parse(endAt) - (endDay ? 1 : 0)) : null;
  if (!start && !end) return [];
  if (!start && end) {
    const suffix = time(end, endDay);
    return [`${date(end, locale)}${suffix ? ` ${suffix}` : ""}`];
  }
  const startDate = formatShanghaiDate(start);
  const endDate = end ? formatShanghaiDate(end) : null;
  const startClock = time(start, startDay);
  const startText = `${date(start, locale)}${startClock ? ` ${startClock}` : ""}`;
  if (!end || startDate === endDate) {
    if (!end || (startDay && endDay)) return [startText];
    return [`${startText}–${time(end, endDay)}`];
  }
  const sameYear = start.getFullYear() === end.getFullYear();
  const endClock = time(end, endDay);
  const endText = `${date(end, locale, !sameYear)}${endClock ? ` ${endClock}` : ""}`;
  return [`${startText}${locale === "zh-cn" ? "至" : "–"}${endText}`];
}
