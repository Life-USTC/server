<script lang="ts" module>
import type { DayTimelineItem } from "#lib/components/calendar/DayTimeline.svelte";

type DatedTimelineItem = DayTimelineItem & { date: string | null };
</script>

<script lang="ts" generics="Item extends DatedTimelineItem">
import type { Snippet } from "svelte";
import AgendaDate, { type TimelineWeekLabels } from "#lib/components/calendar/AgendaDate.svelte";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";

let { items, weekLabels, locale, undatedLabel, today, itemContent }: {
  items: Item[];
  locale: string;
  weekLabels: TimelineWeekLabels;
  undatedLabel: string;
  today: string;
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
    <div>
      <h3 class="text-sm font-medium">
        <AgendaDate {date} {today} {locale} {weekLabels} />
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
