<script lang="ts">
  import type { WorkspaceAgendaDay } from "@/features/workspace/lib/workspace-agenda";
  import { calendarColor } from "./calendar-tone";
  import DayTimeline from "./DayTimeline.svelte";

  export let days: WorkspaceAgendaDay[];
  export let month: string;
  export let locale: string;
  export let emptyLabel: string;
  export let todayLabel: string;
  export let picked: string;
  export let pick: (date: string) => void;
  $: selected = days.find(day => day.key === picked);
  $: english = locale === "en-us";
</script>

<div class="month-layout" data-testid="calendar-agenda">
  <div class="month-board rounded-lg border">
    <div class="grid grid-cols-7 text-center">
      {#each days.slice(0, 7) as day}
        <span class="weekday record-meta">{english ? day.weekdayLabel.slice(0, 3) : day.weekdayLabel.slice(-1)}</span>
      {/each}
      {#each days as day (day.key)}
        {#if !day.key.startsWith(month)}
          <span class="outside" aria-hidden="true"></span>
        {:else}
          <button type="button" class="cell" class:chosen={selected?.key === day.key} class:today={day.isToday}
            aria-label={day.dateLabel + " " + day.weekdayLabel + (day.isToday ? " · " + todayLabel : "") + " · " + day.events.length + (english ? " events" : " 项安排")}
            aria-pressed={selected?.key === day.key} aria-current={day.isToday ? "date" : undefined}
            data-date={day.key} on:click={() => pick(day.key)}>
            <span class="num">{Number(day.key.slice(-2))}</span>
            <span class="summaries">
              {#each day.events.slice(0, 2) as event}
                <span class="summary" style:--event-color={calendarColor(event.done ? "neutral" : event.tone)}>{event.title}</span>
              {/each}
              {#if day.events.length > 2}<span class="extra">+{day.events.length - 2}</span>{/if}
            </span>
            <span class="dots" aria-hidden="true">
              {#each [...new Set(day.events.map(event => calendarColor(event.done ? "neutral" : event.tone)))] as color}
                <i style:background={color}></i>
              {/each}
            </span>
          </button>
        {/if}
      {/each}
    </div>
  </div>
  {#if selected}
    <section id={`agenda-${selected.key}`} aria-label={selected.dateLabel}>
      <h2 class="section-heading border-b pb-2">{selected.dateLabel} · {selected.weekdayLabel}{#if selected.isToday}<span class="record-meta ml-2">{todayLabel}</span>{/if}</h2>
      <div class="pt-2"><DayTimeline items={selected.events} {locale} {emptyLabel} /></div>
    </section>
  {/if}
</div>

<style>
  .month-layout { display:grid; align-items:start; gap:1rem; min-width:0; }
  .month-board { padding:.5rem; overflow:hidden; }
  .weekday { padding-block:.25rem; }
  .summaries { display:none; }

  .cell { display: grid; place-content: center; justify-items: center; position: relative; min-height: 2.75rem; border-radius: .375rem; font-size: .875rem; font-variant-numeric: tabular-nums; cursor: pointer; }
  .cell:hover { background: var(--muted); }
  .cell.today .num { text-decoration: underline; text-underline-offset: 3px; }
  .cell.chosen { background: var(--foreground); color: var(--background); }
  .dots { display:flex; gap:2px; position:absolute; bottom:.28rem; }
  .dots i { width:.3rem; height:.3rem; border-radius:50%; }
  @media (min-width: 80rem) {
    .month-layout { grid-template-columns:minmax(0, 2.45fr) minmax(15rem, 1fr); gap:1.5rem; }
    .month-board { padding:0; }
    .weekday { padding-block:.5rem; background:var(--muted); }
    .cell, .outside { border-radius:0; min-height:6.4rem; border-top:1px solid var(--border); border-right:1px solid var(--border); }
    .cell:nth-child(7n), .outside:nth-child(7n) { border-right:0; }
    .cell { display:flex; flex-direction:column; justify-content:flex-start; gap:.3rem; align-items:flex-start; text-align:start; min-width:0; padding:.4rem; }
    .cell.chosen { background:var(--accent); color:var(--foreground); box-shadow:inset 0 0 0 2px var(--primary); }
    .cell:focus-visible { outline-offset:-3px; }
    .dots { display:none; }
    .summaries { display:grid; gap:.1rem; width:100%; font-size:.75rem; }
    .summary { border-inline-start:2px solid var(--event-color); background:color-mix(in srgb, var(--event-color) 10%, transparent); padding-inline:.25rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .extra { color:var(--muted-foreground); }
  }
</style>
