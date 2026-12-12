<script lang="ts">
import MapPin from "@lucide/svelte/icons/map-pin";
import { calendarColor } from "./calendar-tone";
import type { CalendarTone } from "./types";

export let items: {
  key: string;
  meta: string;
  title: string;
  href: string;
  place?: string;
  done?: boolean;
  tone?: CalendarTone;
  badge?: string;
}[];
export let locale: string;
export let emptyLabel: string;
</script>

{#if items.length}
  <ol class="timeline" data-agenda-view="timeline">
    {#each items as item (item.key)}
      {@const [start, end] = item.meta.split(/\s*[–-]\s*/)}
      <li>
        <a class="row" href={item.href} title={item.badge || undefined} style:--event-color={calendarColor(item.done ? "neutral" : item.tone)}>
          <span class="when tabular-nums" aria-label={item.meta || undefined}>
            <span>{start || (locale === "en-us" ? "Unscheduled" : "时间待定")}</span>
            {#if end}<span class="record-meta">{end}</span>{/if}
          </span>
          <span class="subject">
            <span class="record-title" class:line-through={item.done}>{item.title}</span>
            {#if item.place && item.place !== "—"}
              <span class="place record-meta"><MapPin aria-hidden="true" />{item.place}</span>
            {/if}
          </span>
        </a>
      </li>
    {/each}
  </ol>
{:else if emptyLabel}
  <p class="record-meta">{emptyLabel}</p>
{/if}

<style>
  .row { position: relative; display: grid; grid-template-columns: 4.4rem minmax(0,1fr); gap: 1rem; padding-block: .75rem; }
  .when, .subject { display: flex; flex-direction: column; align-items: flex-start; }
  .when { font-size: .8125rem; line-height: 1.25rem; font-weight: 500; }
  .subject { gap: .25rem; overflow-wrap: anywhere; }
  .row:hover .record-title { text-decoration: underline; }
  .place { display: flex; gap: .25rem; }
  .place :global(svg) { flex: none; width: .875rem; height: .875rem; margin-top: .1875rem; }
  .row::before, .row::after { content: ""; position: absolute; left: 4.4rem; }
  .row::before { top: 0; bottom: 0; border-left: 1px solid var(--border); }
  li:first-child .row::before { top: 1.375rem; }
  li:last-child .row::before { bottom: auto; height: 1.375rem; }
  li:only-child .row::before { display: none; }
  .row::after { top: 1.375rem; width: .4375rem; height: .4375rem; border-radius: 50%; background: var(--event-color); transform: translate(-40%,-50%); }
</style>
