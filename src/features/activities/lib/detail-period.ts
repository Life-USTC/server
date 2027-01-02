import type { CampusPeriod } from "@/features/agent/lib/timeline";
import { youngDateRange } from "@/features/young/lib/young-event-display";
import type { AppLocale } from "@/i18n/config";
import { formatCampusDate } from "@/lib/time/campus-date";
import { formatShanghaiTime } from "@/lib/time/shanghai-format";

export function activityDetailPeriod(
  { startsAt, endsAt, startDay, endDay }: CampusPeriod,
  copy: { startsAt: string; endsAt: string },
  locale: AppLocale,
) {
  if (!startDay && !endDay) {
    return youngDateRange(
      startsAt?.toISOString() ?? null,
      endsAt?.toISOString() ?? null,
      copy,
      locale,
    );
  }
  const label = (value: Date, dayOnly: boolean) => {
    const date = formatCampusDate(value, "", locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    return dayOnly ? date : `${date} ${formatShanghaiTime(value)}`;
  };
  const start = startsAt && label(startsAt, startDay);
  const end = endsAt && label(new Date(+endsAt - (endDay ? 1 : 0)), endDay);
  if (!start) return end ? copy.endsAt.replace("{value}", end) : null;
  if (!end) return copy.startsAt.replace("{value}", start);
  return start === end ? start : `${start} – ${end}`;
}
