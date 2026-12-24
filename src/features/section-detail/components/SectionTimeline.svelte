<script lang="ts" generics="Item extends DayTimelineItem & { date: string | null }">
import type { Snippet } from "svelte";
import AgendaDate from "#lib/components/calendar/AgendaDate.svelte";
import DayTimeline, {
  type DayTimelineItem,
} from "#lib/components/calendar/DayTimeline.svelte";
import type { SectionDetailCopy } from "../lib/section-detail-controller-types";

let {
  items,
  locale,
  today = "",
  sectionCopy,
  itemContent,
}: {
  items: Item[];
  locale: string;
  today?: string;
  sectionCopy: SectionDetailCopy["sectionDetail"];
  itemContent: Snippet<[Item]>;
} = $props();

const days = $derived.by(() => {
  const groups = new Map<string | null, Item[]>();
  for (const item of items) {
    const day = groups.get(item.date);
    if (day) day.push(item);
    else groups.set(item.date, [item]);
  }
  return groups;
});
</script>

<div class="@container/calendar grid min-w-0 gap-1">
  {#each days as [date, day] (date)}
    <div class="grid min-w-0">
      <h3 class="pt-1 text-sm font-medium leading-5">
        {#if date}
          <AgendaDate {date} {today} {locale} weekLabels={sectionCopy.timelineWeekLabels} />
        {:else}
          {sectionCopy.dateTBD}
        {/if}
      </h3>
      <DayTimeline compact items={day} {locale} showMissingTime={date !== null} {itemContent} />
    </div>
  {/each}
</div>
