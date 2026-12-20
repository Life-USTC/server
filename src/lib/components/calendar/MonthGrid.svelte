<script lang="ts" module>
export type MonthDay = {
  key: string;
  label: string;
  isToday?: boolean;
  outside?: boolean;
  compactLabel?: string;
  events: { title: string; color: string; badge?: string }[];
};
</script>

<script lang="ts">
import { addCampusDays, campusWeekStartKey } from "@/lib/time/campus-date";

type MonthGridProps = {
  days: MonthDay[];
  weekdays: string[];
  selected: string;
} & (
  | { hrefFor: (key: string) => string; onselect?: never }
  | { onselect: (key: string) => Promise<void>; hrefFor?: never }
);

let { days, weekdays, selected, hrefFor, onselect }: MonthGridProps = $props();

const padding = $derived((7 - (days.length % 7)) % 7);

async function moveDay(
  event: KeyboardEvent & { currentTarget: HTMLButtonElement },
  key: string,
) {
  if (!onselect || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }
  let next: string;
  switch (event.key) {
    case "ArrowLeft": next = addCampusDays(key, -1); break;
    case "ArrowRight": next = addCampusDays(key, 1); break;
    case "ArrowUp": next = addCampusDays(key, -7); break;
    case "ArrowDown": next = addCampusDays(key, 7); break;
    case "Home": next = campusWeekStartKey(key); break;
    case "End": next = addCampusDays(campusWeekStartKey(key), 6); break;
    default: return;
  }

  event.preventDefault();
  const grid = event.currentTarget.parentElement;
  await onselect(next);
  // Changing months replaces the focused button.
  grid?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
}

function accessibleName(day: MonthDay) {
  if (!day.events.length) return day.label;
  const summary = day.events
    .slice(0, 2)
    .map(({ title, badge }) => badge ? `${title} (${badge})` : title)
    .join(" · ");
  const more = day.events.length > 2 ? ` +${day.events.length - 2}` : "";
  return `${Number(day.key.slice(-2))} ${summary}${more} · ${day.label}`;
}
</script>

{#snippet content(day: MonthDay)}
  <span class="num">{Number(day.key.slice(-2))}</span>
  <span class="summaries" aria-hidden="true">
    {#each day.events.slice(0, 2) as event (event)}
      <span class="summary" style:--event-color={event.color}>
        {#if event.badge}<span class="subscription-role">{event.badge}</span>{/if}{event.title}
      </span>
    {/each}
    {#if day.events.length > 2}<span>+{day.events.length - 2}</span>{/if}
  </span>
  {#if day.compactLabel !== undefined}
    <span class="compact-label" aria-hidden="true">{day.compactLabel}</span>
  {:else}
    <span class="dots" aria-hidden="true">
      {#each new Set(day.events.map(event => event.color)) as color (color)}
        <i style:background={color}></i>
      {/each}
    </span>
  {/if}
{/snippet}

<div class="month-board rounded-lg border" data-slot="month-grid">
  <div class="grid grid-cols-7 text-center">
    {#each weekdays as weekday (weekday)}
      <span class="weekday record-meta">{weekday[0]}{#if weekday.length > 1}<span class="@max-[14rem]/calendar:sr-only">{weekday.slice(1)}</span>{/if}</span>
    {/each}
    {#each days as day (day.key)}
      {#if day.outside}
        <span class="outside" aria-hidden="true"></span>
      {:else if hrefFor}
        <a class="cell" class:chosen={selected === day.key} class:today={day.isToday}
          aria-label={accessibleName(day)} aria-current={day.isToday ? "date" : undefined}
          data-selected={selected === day.key} data-date={day.key} href={hrefFor(day.key)}>
          {@render content(day)}
        </a>
      {:else}
        <button type="button" class="cell" class:chosen={selected === day.key} class:today={day.isToday}
          aria-label={accessibleName(day)} aria-pressed={selected === day.key} aria-current={day.isToday ? "date" : undefined}
          data-selected={selected === day.key} data-date={day.key}
          tabindex={selected === day.key ? 0 : -1}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End"
          onkeydown={(event) => moveDay(event, day.key)}
          onclick={() => onselect?.(day.key)}>
          {@render content(day)}
        </button>
      {/if}
    {/each}
    {#each Array(padding) as _, index (index)}
      <span class="outside" aria-hidden="true"></span>
    {/each}
  </div>
</div>

<style>
  .month-board { padding: .5rem; overflow: hidden; min-width: 0; }
  .weekday { padding-block: .25rem; }
  .summaries { display: none; }

  .cell {
    display: grid;
    place-content: center;
    justify-items: center;
    position: relative;
    min-width: 0;
    min-height: 2.75rem;
    border-radius: var(--radius-md);
    font-size: .875rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .cell:hover { background: var(--muted); }
  .cell.today .num { text-decoration: underline; text-underline-offset: 3px; }
  .cell.chosen {
    background: var(--accent);
    color: var(--foreground);
    box-shadow: inset 0 0 0 2px var(--primary-text);
  }
  .cell.chosen .num { font-weight: 600; }
  .cell:focus-visible { outline: 2px solid var(--foreground); outline-offset: -4px; }
  .dots { display: flex; gap: 2px; position: absolute; bottom: .4rem; }
  .dots i { width: .3rem; height: .3rem; border-radius: 50%; }
  .chosen .dots i { outline: 1px solid var(--background); }
  .compact-label {
    min-width: 1.75em;
    height: 1.4em;
    padding-inline: .2em;
    border-radius: 999px;
    font-size: min(.75rem, 5.5cqi);
    line-height: 1.4;
    font-weight: 600;
    background: var(--accent);
    color: var(--primary-text);
  }
  .compact-label:empty { visibility: hidden; }
  .chosen .compact-label { background: var(--background); }

  @container calendar (width < 14rem) {
    .month-board { padding-inline: .125rem; }
  }

  @container calendar (width >= 54rem) {
    @media (min-width: 80rem) {
      .month-board { padding: 0; }
      .weekday {
        padding-block: .5rem;
        background: color-mix(in srgb, var(--muted) 30%, transparent);
      }
      .cell, .outside {
        border-radius: 0;
        min-height: 6.4rem;
        border-top: 1px solid var(--border);
        border-right: 1px solid var(--border);
      }
      .cell:nth-child(7n), .outside:nth-child(7n) { border-right: 0; }
      .cell {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        gap: .3rem;
        align-items: flex-start;
        text-align: start;
        padding: .4rem;
      }
      .dots, .compact-label { display: none; }
      .summaries { display: grid; gap: .1rem; width: 100%; font-size: .75rem; }
      .subscription-role { display: block; font-weight: 600; color: var(--primary-text); }
      .summary {
        border-inline-start: 2px solid var(--event-color);
        background: color-mix(in srgb, var(--event-color) 10%, transparent);
        padding-inline: .25rem;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  }
</style>
