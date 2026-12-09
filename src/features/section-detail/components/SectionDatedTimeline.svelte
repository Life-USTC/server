<script lang="ts" module>
import type { DayTimelineItem } from "#lib/components/calendar/DayTimeline.svelte";

type DatedTimelineItem = DayTimelineItem & { date: string | null };
</script>

<script lang="ts" generics="Item extends DatedTimelineItem">
import type { Snippet } from "svelte";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";
import { formatCampusDate } from "@/lib/time/campus-date";

let { items, locale, undatedLabel, weekStart, nextWeek, itemContent }: {
  items: Item[];
  locale: string;
  undatedLabel: string;
  weekStart: string;
  nextWeek: string;
  itemContent: Snippet<[Item]>;
} = $props();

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
        {#if date >= weekStart && date < nextWeek}
          <time datetime={date}>{weekday}<span class="record-meta"> · {formatCampusDate(date, date, locale, { month: "short", day: "numeric" })}</span></time>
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
