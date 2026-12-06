<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import ArrowRight from "@lucide/svelte/icons/arrow-right";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import CompactEmpty from "#lib/components/CompactEmpty.svelte";
import CalendarGrid from "#lib/components/calendar/CalendarGrid.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button, buttonVariants } from "#lib/components/ui/button/index.js";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import {
  normalizeYoungCalendarDate,
  type YoungCalendarView,
  youngCalendarAgenda,
  youngCalendarDays,
  youngCalendarHeading,
  youngCalendarNextDate,
  youngCalendarPreviousDate,
  youngCalendarRange,
  youngCalendarWeeks,
  youngEventTimes,
} from "../lib/young-calendar";
import { youngDateRange, youngDateTime } from "../lib/young-event-display";
import type {
  YoungCalendarEvent,
  YoungEventTimeBasis,
} from "../server/young-event-service";

import YoungMonthAgenda from "./YoungMonthAgenda.svelte";

const calendarControl = "h-11 min-w-11 px-0 md:h-9 md:min-w-9";

export let anchorDate: string;
export let events: YoungCalendarEvent[] = [];
export let locale = "zh-cn";
export let referenceNow: string | undefined = undefined;
$: calendarLabelControl =
  locale === "zh-cn" ? calendarControl : `${calendarControl} w-auto px-3`;
export let timeBasis: YoungEventTimeBasis = "activity";
export let view: YoungCalendarView = "month";
export let conflictIds = new Set<string>();
export let conflictLabel = "";
export let labels: {
  agenda: string;
  viewLabel: string;
  earlierDates: string;
  month: string;
  next: string;
  previous: string;
  today: string;
  week: string;
  day: string;
  moreEvents: string;
  calendarEmpty: string;
  dayTimes: string;
  crossDayRanges: string;
  startsAt: string;
  endsAt: string;
};
export let hrefFor: (view: YoungCalendarView, date: string) => string = (
  targetView,
  date,
) => `/catalog/young-events/calendar?view=${targetView}&date=${date}`;
export let eventHref = (event: YoungCalendarEvent) =>
  `/catalog/young-events/${event.youngId}`;

$: range = youngCalendarRange(view, anchorDate);
$: days = youngCalendarDays(
  view,
  range,
  events,
  referenceNow ? new Date(referenceNow) : undefined,
  timeBasis,
  anchorDate,
);
$: dayFormatter = createShanghaiDateTimeFormatter(locale, { day: "numeric" });
$: weeks = youngCalendarWeeks(days).map((week) => ({
  days: week.days.map((day) => ({
    key: day.key,
    moreHref: hrefFor("day", day.key),
    label: dayFormatter.format(day.date),
    isToday: day.isToday,
    isMuted: day.isMuted,
    events: (view === "day" ? day.events : day.startingEvents).map((event) => ({
      href: eventHref(event),
      label: event.name,
      meta: formatClock(event),
      title: [
        event.name,
        formatTime(event),
        event.location,
        conflictIds.has(event.youngId) ? conflictLabel : null,
      ]
        .filter(Boolean)
        .join(" · "),
      badge: conflictIds.has(event.youngId) ? conflictLabel : undefined,
      tone: event.sourceMissing ? ("neutral" as const) : ("primary" as const),
    })),
  })),
}));
$: heading = youngCalendarHeading(view, anchorDate, locale);
$: agenda = youngCalendarAgenda(days, anchorDate);

function formatClock(event: YoungCalendarEvent) {
  const { startAt: start } = youngEventTimes(event, timeBasis);
  if (!start) return "";
  return createShanghaiDateTimeFormatter(locale, {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(start));
}

function formatTime(event: YoungCalendarEvent) {
  const { startAt: start, endAt: end } = youngEventTimes(event, timeBasis);
  return youngDateRange(start, end, labels) ?? "";
}

function crossesDate(event: YoungCalendarEvent) {
  const { startAt: start, endAt: end } = youngEventTimes(event, timeBasis);
  return Boolean(
    start &&
      end &&
      youngDateTime(start)?.split(" ")[0] !== youngDateTime(end)?.split(" ")[0],
  );
}
</script>

{#snippet eventRows(items: typeof events)}
  <ul class="record-list">
    {#each items as event (event.youngId)}
      <li>
        <a class="record-row [overflow-wrap:anywhere] hover:bg-muted/60" href={eventHref(event)}>
          <span class="record-title" data-slot="item-title">{event.name}</span>
          <span class="record-meta tabular-nums" data-slot="item-description">{formatTime(event)}</span>
          {#if event.location}<span class="record-meta" data-slot="item-description">{event.location}</span>{/if}
          {#if conflictIds.has(event.youngId)}<Badge variant="secondary" class="justify-self-start">{conflictLabel}</Badge>{/if}
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet agendaRows(agendaDays: typeof days, prefix = "young-agenda")}
  {#each agendaDays as day}
    {@const visible = view === "day" ? day.events : day.startingEvents}
    {@const limit = view === "week" ? 6 : view === "month" ? 3 : visible.length}
    {@const dayLabel = createShanghaiDateTimeFormatter(locale, {timeZone: "Asia/Shanghai", weekday: "long", month: "short", day: "numeric"}).format(day.date)}
    <section aria-labelledby={`${prefix}-${day.key}`} class="grid min-w-0 gap-2">
      <h3 id={`${prefix}-${day.key}`} class="text-sm font-medium">
        {#if view === "day"}
          {dayLabel}
        {:else}
          <a class="hover:underline" href={hrefFor("day", day.key)}>{dayLabel}</a>
        {/if}
        {#if day.isToday}<Badge variant="secondary">{labels.today}</Badge>{/if}
      </h3>
      {#if view === "day"}
        {#each [false, true] as crossDay}
          {@const group = visible.filter((event) => crossesDate(event) === crossDay)}
          {#if group.length}
            <div class="grid min-w-0 gap-1">
              <h4 class="text-sm font-medium">{crossDay ? labels.crossDayRanges : labels.dayTimes}</h4>
              {@render eventRows(group)}
            </div>
          {/if}
        {/each}
      {:else}
        {@render eventRows(visible.slice(0, limit))}
        {#if visible.length > limit}
          <a class="record-meta underline" href={hrefFor("day", day.key)}>{labels.moreEvents.replace("{count}", String(visible.length - limit))}</a>
        {/if}
      {/if}
    </section>
  {/each}
{/snippet}

<section class="grid gap-4" data-testid="young-calendar">
  <div class="flex min-w-0 flex-wrap items-center justify-between gap-y-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3">
    <div class="flex shrink-0 items-center gap-1 sm:gap-2">
      <Button size="icon" class={calendarControl} aria-label={labels.previous} variant="outline" href={hrefFor(view, youngCalendarPreviousDate(view, anchorDate))}>
        <ArrowLeft class="size-6" aria-hidden="true" />
      </Button>
      <Button size="icon" class={calendarLabelControl} variant="outline" href={hrefFor(view, normalizeYoungCalendarDate(referenceNow?.slice(0, 10) ?? null))}>{labels.today}</Button>
      <Button size="icon" class={calendarControl} aria-label={labels.next} variant="outline" href={hrefFor(view, youngCalendarNextDate(view, anchorDate))}>
        <ArrowRight class="size-6" aria-hidden="true" />
      </Button>
    </div>
    <h2 class="order-first basis-full min-w-0 break-words font-medium text-sm sm:order-none sm:text-center sm:text-base">{heading}</h2>
    <nav aria-label={labels.viewLabel} class="inline-grid grid-flow-col auto-cols-fr items-center justify-self-end rounded-full bg-muted">
      {#each ["day", "week", "month"] as targetView}
        <Button size="icon" class={`${calendarLabelControl} border-[3px] border-transparent aria-[current=page]:bg-background aria-[current=page]:inset-shadow-[0_0_0_1px_var(--border)]`} variant="ghost" aria-current={view === targetView ? "page" : undefined} href={hrefFor(targetView as YoungCalendarView, anchorDate)}>{labels[targetView as YoungCalendarView]}</Button>
      {/each}
    </nav>
  </div>

  {#if events.length === 0}
    <CompactEmpty
      class="justify-self-stretch"
      description={labels.calendarEmpty}
    />
  {/if}

  {#if view === "month" && timeBasis === "activity"}
    <YoungMonthAgenda {anchorDate} {events} {locale} {eventHref} {conflictIds} {conflictLabel} hrefFor={(day) => hrefFor("month", day)} />
  {:else}
  <div class="md:hidden" data-testid="young-calendar-agenda">
    <div aria-label={labels.agenda} class="grid gap-5" role="region">
      {@render agendaRows(agenda.current)}
      {#if agenda.earlier.length}
        <Collapsible class="grid gap-3">
          <CollapsibleTrigger class={buttonVariants({ variant: "outline", class: "justify-self-start" })}>{labels.earlierDates}</CollapsibleTrigger>
          <CollapsiblePanel class="grid gap-5">{@render agendaRows(agenda.earlier)}</CollapsiblePanel>
        </Collapsible>
      {/if}
    </div>
  </div>

  <div class="hidden min-w-0 md:block" data-testid="young-calendar-grid">
    {#if view === "day"}
      <div class="grid min-w-0 gap-2">
        {@render agendaRows(days, "young-grid")}
      </div>
    {:else}
      <CalendarGrid
        density="lines"
        emptyLabel=""
        eventLimit={view === "week" ? 6 : 3}
        moreLabel={(count) => labels.moreEvents.replace("{count}", String(count))}
        minWidth="760px"
        {weeks}
        variant={view === "week" ? "week" : "month"}
        weekdays={weeks[0]?.days.map((day) =>
          createShanghaiDateTimeFormatter(locale, {
            timeZone: "Asia/Shanghai",
            weekday: "short",
          }).format(new Date(`${day.key}T12:00:00+08:00`)),
        ) ?? []}
      />
    {/if}
  </div>
  {/if}
</section>
