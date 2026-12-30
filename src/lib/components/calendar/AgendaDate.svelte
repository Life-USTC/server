<script lang="ts" module>
export type TimelineWeekLabels = { current: string; next: string };
</script>

<script lang="ts">
import {
  addCampusDays,
  campusWeekStartKey,
  formatCampusDate,
  isCampusDateKey,
} from "@/lib/time/campus-date";

let { date, today, locale, weekLabels }: {
  date: string;
  today: string;
  locale: string;
  weekLabels: TimelineWeekLabels;
} = $props();

const nextWeek = $derived(
  isCampusDateKey(today) ? addCampusDays(campusWeekStartKey(today), 7) : "",
);
const followingWeek = $derived(nextWeek ? addCampusDays(nextWeek, 7) : "");
const relative = $derived(
  Boolean(nextWeek && date >= today && date < followingWeek),
);
const weekday = $derived(
  formatCampusDate(date, "", locale, { weekday: "short" }),
);
const label = $derived(
  relative
    ? (date < nextWeek ? weekLabels.current : weekLabels.next).replace(
        "{weekday}",
        locale === "zh-cn"
          ? formatCampusDate(date, weekday, locale, { weekday: "short" })
          : weekday,
      )
    : formatCampusDate(date, date, locale, {
        year: date.slice(0,4)===today.slice(0,4)?undefined:"numeric",
        month: "short",
        day: "numeric",
      }),
);
</script>

<time datetime={date}>{label}<span class="record-meta ms-1">· {relative ? formatCampusDate(date, date, locale, { year: date.slice(0,4)===today.slice(0,4)?undefined:"numeric", month: "short", day: "numeric" }) : weekday}</span></time>
