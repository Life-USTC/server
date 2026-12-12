<script lang="ts">
import type { WorkspaceAgendaDay } from "@/features/workspace/lib/workspace-agenda";
import AgendaDate from "./AgendaDate.svelte";
import { calendarColor } from "./calendar-tone";
import DayTimeline from "./DayTimeline.svelte";
import MonthGrid from "./MonthGrid.svelte";

export let days: WorkspaceAgendaDay[];
export let month: string;
export let locale: string;
export let emptyLabel: string;
export let today: string;
export let todayLabel: string;
export let picked: string;
export let pick: (date: string) => void;
$: selected = days.find((day) => day.key === picked);
$: english = locale === "en-us";
</script>

<div class="calendar-month-layout" >
  <MonthGrid selected={picked} onselect={pick}
    weekdays={days.slice(0, 7).map(day => english ? day.weekdayLabel.slice(0, 3) : day.weekdayLabel.slice(-1))}
    days={days.map(day => ({ key: day.key, label: `${day.dateLabel} ${day.weekdayLabel} · ${day.events.length} ${english ? "events" : "项安排"}`, isToday: day.isToday, outside: !day.key.startsWith(month), events: day.events.map(event => ({ title: event.typeLabel ? `${event.typeLabel}｜${event.title}` : event.title, color: calendarColor(event.done ? "neutral" : event.tone) })) }))} />
  {#if selected}
    <section id={`agenda-${selected.key}`} aria-label={selected.dateLabel}>
      <h2 class="section-heading border-b pb-2"><AgendaDate date={selected.key} {today} {locale} />{#if selected.isToday}<span class="record-meta ml-2">{todayLabel}</span>{/if}</h2>
      <div class="pt-2"><DayTimeline items={selected.events} {locale} {emptyLabel} /></div>
    </section>
  {/if}
</div>
