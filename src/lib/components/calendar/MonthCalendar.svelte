<script lang="ts">
import { formatCampusDate } from "@/lib/time/campus-date";
import AgendaDate, { type TimelineWeekLabels } from "./AgendaDate.svelte";
import { calendarColor } from "./calendar-tone";
import DayTimeline, { type DayTimelineItem } from "./DayTimeline.svelte";
import MonthGrid from "./MonthGrid.svelte";

type MonthCalendarDay = {
  key: string;
  dateLabel: string;
  weekdayLabel: string;
  isToday: boolean;
  events: DayTimelineItem[];
};

let {
  days,
  month,
  locale,
  today,
  weekLabels,
  todayLabel,
  emptyLabel,
  status,
  loadingLabel,
  picked,
  pick,
}: {
  days: MonthCalendarDay[];
  month: string;
  locale: string;
  weekLabels: TimelineWeekLabels;
  today: string;
  todayLabel: string;
  emptyLabel: string;
  status: "loading" | "failed" | "ready";
  loadingLabel: string;
  picked: string;
  pick: (date: string) => Promise<void>;
} = $props();

const selected = $derived(days.find((day) => day.key === picked));
const english = $derived(locale === "en-us");
const weekdays = $derived(
  days
    .slice(0, 7)
    .map(({ weekdayLabel }) =>
      english ? weekdayLabel.slice(0, 3) : weekdayLabel.slice(-1),
    ),
);
const cells = $derived(
  days.map((day) => {
    const count = day.events.length;
    const total = english
      ? `${count} ${count === 1 ? "event" : "events"}`
      : `${count} 项安排`;
    return {
      key: day.key,
      label: `${day.dateLabel} ${day.weekdayLabel}${status === "ready" ? ` · ${total}` : ""}`,
      isToday: day.isToday,
      outside: !day.key.startsWith(month),
      events: day.events.map((event) => ({
        title: event.typeLabel
          ? `${event.typeLabel}｜${event.title}`
          : event.courseName
            ? `${event.title}｜${event.courseName}`
            : event.title,
        color: calendarColor(event.done ? "neutral" : event.tone),
        badge: event.badge,
      })),
    };
  }),
);
</script>

<div class="calendar-month-layout" aria-busy={status === "loading"}>
  <MonthGrid selected={picked} onselect={pick} {weekdays} days={cells} />
  {#if selected}
    <section id={`agenda-${selected.key}`} aria-label={selected.dateLabel}>
      <h2 class="sr-only xl:@min-[54rem]/calendar:not-sr-only xl:@min-[54rem]/calendar:mb-2">
        <span class="section-heading flex flex-wrap items-baseline gap-x-2 border-b pb-2">
          {#if selected.isToday}
            {todayLabel}
            <time class="record-meta" datetime={today}>
              {formatCampusDate(today, selected.dateLabel, locale, { weekday: "short", month: "short", day: "numeric" })}
            </time>
          {:else}
            <AgendaDate date={selected.key} {today} {locale} {weekLabels} />
          {/if}
        </span>
      </h2>
      {#if selected.events.length || status === "ready"}
        <DayTimeline items={selected.events} {locale} {emptyLabel} />
      {:else if status === "loading"}
        <p class="record-meta" role="status">{loadingLabel}</p>
      {/if}
    </section>
  {/if}
</div>
