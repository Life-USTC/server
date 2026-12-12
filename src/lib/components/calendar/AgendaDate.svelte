<script lang="ts">
import { getWorkspacePageCopy } from "@/lib/shell/page-copy";
import {
  addCampusDays,
  campusWeekStartKey,
  formatCampusDate,
  isCampusDateKey,
} from "@/lib/time/campus-date";

let { date, today, locale }: { date: string; today: string; locale: string } =
  $props();

const nextWeek = $derived(
  isCampusDateKey(today) ? addCampusDays(campusWeekStartKey(today), 7) : "",
);
const followingWeek = $derived(nextWeek ? addCampusDays(nextWeek, 7) : "");
const relative = $derived(
  Boolean(nextWeek && date >= today && date < followingWeek),
);
const weekday = $derived(
  formatCampusDate(date, "", locale, { weekday: "long" }),
);
const weekLabels = $derived(
  getWorkspacePageCopy(locale === "en-us" ? "en-us" : "zh-cn").sectionDetail
    .timelineWeekLabels,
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
        year: "numeric",
        month: "short",
        day: "numeric",
      }),
);
</script>

<time datetime={date}>{label}<span class="record-meta ms-1">· {relative ? formatCampusDate(date, date, locale, { month: "short", day: "numeric" }) : weekday}</span></time>
