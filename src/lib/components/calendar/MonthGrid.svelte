<script lang="ts" module>
export type MonthDay = {
  key: string;
  label: string;
  isToday?: boolean;
  outside?: boolean;
  events: { title: string; color: string }[];
};
</script>

<script lang="ts">
let { days, weekdays, selected, hrefFor, onselect }: {
  days: MonthDay[];
  weekdays: string[];
  selected: string;
  hrefFor?: (key: string) => string;
  onselect?: (key: string) => void;
} = $props();

function accessibleName(day: MonthDay) {
  if (!day.events.length) return day.label;
  const summary = day.events.slice(0, 2).map((event) => event.title).join("");
  const more = day.events.length > 2 ? ` +${day.events.length - 2}` : "";
  return `${Number(day.key.slice(-2))} ${summary}${more} · ${day.label}`;
}
</script>

{#snippet content(day: MonthDay)}
  <span class="num">{Number(day.key.slice(-2))}</span>
  <span class="summaries" aria-hidden="true">
    {#each day.events.slice(0, 2) as event}
      <span class="summary" style:--event-color={event.color}>{event.title}</span>
    {/each}
    {#if day.events.length > 2}<span>+{day.events.length - 2}</span>{/if}
  </span>
  <span class="dots" aria-hidden="true">
    {#each [...new Set(day.events.map(event => event.color))] as color}<i style:background={color}></i>{/each}
  </span>
{/snippet}

<div class="month-board rounded-lg border" data-slot="month-grid">
  <div class="grid grid-cols-7 text-center">
    {#each weekdays as weekday}<span class="weekday record-meta">{weekday}</span>{/each}
    {#each days as day (day.key)}
      {#if day.outside}
        <span class="outside" aria-hidden="true"></span>
      {:else if hrefFor}
        <a class="cell" class:chosen={selected === day.key} class:today={day.isToday}
          aria-label={accessibleName(day)} aria-current={selected === day.key ? "date" : undefined}
          data-selected={selected === day.key} data-date={day.key} href={hrefFor(day.key)}>
          {@render content(day)}
        </a>
      {:else}
        <button type="button" class="cell" class:chosen={selected === day.key} class:today={day.isToday}
          aria-label={accessibleName(day)} aria-pressed={selected === day.key} aria-current={day.isToday ? "date" : undefined}
          data-selected={selected === day.key} data-date={day.key} onclick={() => onselect?.(day.key)}>
          {@render content(day)}
        </button>
      {/if}
    {/each}
    {#each Array.from({ length: (7 - days.length % 7) % 7 }) as _}<span class="outside" aria-hidden="true"></span>{/each}
  </div>
</div>

<style>
  .month-board { padding:.5rem; overflow:hidden; min-width:0; }
  .weekday { padding-block:.25rem; }
  .summaries { display:none; }
  .cell { display:grid; place-content:center; justify-items:center; position:relative; min-width:0; min-height:2.75rem; border-radius:var(--radius-md); font-size:.875rem; font-variant-numeric:tabular-nums; cursor:pointer; }
  .cell:hover { background:var(--muted); }
  .cell.today .num { text-decoration:underline; text-underline-offset:3px; }
  .cell.chosen { background:var(--foreground); color:var(--background); }
  .cell:focus-visible { outline:2px solid var(--ring); outline-offset:-2px; }
  .dots { display:flex; gap:2px; position:absolute; bottom:.28rem; }
  .dots i { width:.3rem; height:.3rem; border-radius:50%; }
  .chosen .dots i { outline:1px solid var(--background); }
  @media (min-width:80rem) {
    .month-board { padding:0; }
    .weekday { padding-block:.5rem; background:color-mix(in srgb, var(--muted) 30%, transparent); }
    .cell, .outside { border-radius:0; min-height:6.4rem; border-top:1px solid var(--border); border-right:1px solid var(--border); }
    .cell:nth-child(7n), .outside:nth-child(7n) { border-right:0; }
    .cell { display:flex; flex-direction:column; justify-content:flex-start; gap:.3rem; align-items:flex-start; text-align:start; padding:.4rem; }
    .cell.chosen { background:var(--accent); color:var(--foreground); box-shadow:inset 0 0 0 2px var(--primary); }
    .dots { display:none; }
    .summaries { display:grid; gap:.1rem; width:100%; font-size:.75rem; }
    .summary { border-inline-start:2px solid var(--event-color); background:color-mix(in srgb,var(--event-color) 10%,transparent); padding-inline:.25rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  }
</style>
