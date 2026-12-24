<script lang="ts" module>
import type { ModelIconName } from "#lib/model-icons.js";
import type { CalendarTone } from "./types";

export type DayTimelineItem = {
  key: string;
  meta: string;
  title: string;
  model?: ModelIconName;
  courseName?: string;
  typeLabel?: string;
  href?: string;
  id?: string;
  place?: string;
  done?: boolean;
  tone?: CalendarTone;
  badge?: string;
};
</script>

<script lang="ts" generics="Item extends DayTimelineItem">
import MapPin from "@lucide/svelte/icons/map-pin";
import type { Snippet } from "svelte";
import AgendaEventTitle from "./AgendaEventTitle.svelte";
import { calendarColor } from "./calendar-tone";

let {
  items,
  locale,
  emptyLabel,
  itemContent,
  annotation,
  compact = false,
  showMissingTime = true,
}: {
  items: Item[];
  locale: string;
  emptyLabel: string;
  itemContent?: Snippet<[Item]>;
  annotation?: Snippet<[Item]>;
  compact?: boolean;
  showMissingTime?: boolean;
} = $props();
</script>

{#if items.length}
  <ol class="timeline" class:compact data-agenda-view="timeline">
    {#each items as item (item.key)}
      {@const [start, end] = item.meta.split(/\s*[–-]\s*/)}
      <li>
        <svelte:element this={item.href ? "a" : "div"} id={item.id} class="row" href={item.href} style:--event-color={calendarColor(item.done ? "neutral" : item.tone)}>
          <span class="when tabular-nums" aria-label={item.meta || undefined}>
            {#if start || showMissingTime}
              <span>{start || (locale === "en-us" ? "Time TBD" : "时间待定")}</span>
            {/if}
            {#if end}<span class="record-meta">{end}</span>{/if}
          </span>
          <div class="subject">
            {#if itemContent}
              {@render itemContent(item)}
            {:else}
              <span class="record-title">
                <AgendaEventTitle model={item.model} prefix={item.typeLabel} title={item.title} courseName={item.courseName} done={item.done} badge={item.badge}>
                  {@render annotation?.(item)}
                </AgendaEventTitle>
              </span>
              {#if item.place && item.place !== "—"}
                <span class="place record-meta"><MapPin aria-hidden="true" />{item.place}</span>
              {/if}
            {/if}
          </div>
        </svelte:element>
      </li>
    {/each}
  </ol>
{:else if emptyLabel}
  <p class="record-meta">{emptyLabel}</p>
{/if}

<style>
  .timeline { --row-inset: .75rem; --marker: calc(var(--row-inset) + .625rem); }
  .timeline.compact { --row-inset: .25rem; }
  .compact .subject { gap: .125rem; }
  .row { position: relative; display: grid; grid-template-columns: 4.4rem minmax(0,1fr); gap: 1rem; padding-block: var(--row-inset); }
  .compact .row { grid-template-columns: 3.25rem minmax(0,1fr); padding-inline-start: 1rem; gap: .5rem; }
  .compact .row:has(.when:empty) { grid-template-columns: minmax(0,1fr); }
  .compact .when:empty { display: none; }
  .compact .row::before, .compact .row::after { left: .2rem; }
  .when, .subject { display: flex; flex-direction: column; align-items: flex-start; }
  .when { font-size: .8125rem; line-height: 1.25rem; font-weight: 500; }
  .subject { gap: .25rem; overflow-wrap: anywhere; }
  a.row:hover .record-title { text-decoration: underline; }
  .place { display: flex; gap: .25rem; }
  .place :global(svg) { flex: none; width: 1rem; height: .875rem; margin-top: .1875rem; }
  .row::before, .row::after { content: ""; position: absolute; left: 4.4rem; }
  .row::before { top: 0; bottom: 0; border-left: 1px solid var(--border); }
  li:first-child .row::before { top: var(--marker); }
  li:last-child .row::before { bottom: auto; height: var(--marker); }
  li:only-child .row::before { display: none; }
  .row::after { top: var(--marker); width: .4375rem; height: .4375rem; border-radius: 50%; background: var(--event-color); transform: translate(-40%,-50%); }

  @container calendar (width < 14rem) {
    .row, .compact .row { grid-template-columns: minmax(0, 1fr); gap: .125rem; padding-inline-start: .85rem; }
    .row::before, .row::after { left: .2rem; }
    .when { display: block; }
    .when span + span::before { content: " – "; }
  }
</style>
