<script lang="ts" module>
import type { DayTimelineItem } from "#lib/components/calendar/DayTimeline.svelte";

type DatedTimelineItem = DayTimelineItem & { date: string | null };
</script>

<script lang="ts" generics="Item extends DatedTimelineItem">
import type { Snippet } from "svelte";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";
import { formatMessage } from "@/features/section-detail/lib/display";
import { addCampusDays, formatCampusDate } from "@/lib/time/campus-date";

let { items, locale, undatedLabel, today, nextWeek, weekLabels, itemContent }: {
  items: Item[];
  locale: string;
  undatedLabel: string;
  today: string;
  nextWeek: string;
  weekLabels: { current: string; next: string };
  itemContent: Snippet<[Item]>;
} = $props();

const followingWeek = $derived(addCampusDays(nextWeek, 7));

const groups = $derived.by(() => {
  const dated = new Map<string, Item[]>();
  const undated: Item[] = [];
  for (const item of items) {
    if (!item.date) {
      undated.push(item);
      continue;
    }
    const day = dated.get(item.date);
    if (day) day.push(item);
    else dated.set(item.date, [item]);
  }
  return { dated, undated };
});
</script>

<div class="grid gap-4">
  {#each groups.dated as [date, day] (date)}
    {@const weekday = formatCampusDate(date, "", locale, { weekday: "long" })}
    <div>
      <h3 class="text-sm font-medium">
        {#if date >= today && date < followingWeek}
          {@const label = formatMessage(date < nextWeek ? weekLabels.current : weekLabels.next, {
            weekday: locale === "zh-cn" ? formatCampusDate(date, weekday, locale, { weekday: "short" }) : weekday,
          })}
          <time datetime={date}>{label}<span class="record-meta ms-1">· {formatCampusDate(date, date, locale, { month: "short", day: "numeric" })}</span></time>
        {:else}
          <time datetime={date}>{formatCampusDate(date, date, locale, { year: "numeric", month: "short", day: "numeric" })}</time>
          <span class="record-meta"> · {weekday}</span>
        {/if}
      </h3>
      <DayTimeline items={day} {locale} {itemContent} emptyLabel="" />
    </div>
  {/each}
  {#if groups.undated.length}
    <div>
      <h3 class="text-sm font-medium">{undatedLabel}</h3>
      <DayTimeline items={groups.undated} {locale} {itemContent} emptyLabel="" showMissingTime={false} />
    </div>
  {/if}
</div>
