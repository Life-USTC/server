<script lang="ts">
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import CalendarGrid from "#lib/components/calendar/CalendarGrid.svelte";
import CalendarNavigation from "#lib/components/calendar/CalendarNavigation.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { buttonVariants } from "#lib/components/ui/button/index.js";
import CalendarActivityCard from "@/features/activities/components/CalendarActivityCard.svelte";
import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import {
  activityCardTime,
  activityRowId,
  activityRowSource,
  noticeActivityDays,
} from "@/features/activities/lib/directory-display";
import type { ActivityCalendarEvent } from "@/features/activities/server/directory";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import {
  type YoungCalendarDay,
  type YoungCalendarRange,
  type YoungCalendarView,
  youngCalendarAgenda,
  youngCalendarDays,
  youngCalendarHeading,
  youngCalendarNextDate,
  youngCalendarPreviousDate,
  youngCalendarWeeks,
  youngEventTimes,
} from "../lib/young-calendar";
import type { YoungCalendarConflicts } from "../lib/young-calendar-conflicts";
import type { YoungEventTimeBasis } from "../server/young-event-service";
import YoungMonthAgenda from "./YoungMonthAgenda.svelte";

type Labels = {
  agenda: string;
  sourceMissing: string;
  noSessions: string;
  ongoing: string;
  viewLabel: string;
  earlierDates: string;
  next: string;
  previous: string;
  today: string;
  moreEvents: string;
  calendarEmpty: string;
  dayTimes: string;
  crossDayRanges: string;
  startsAt: string;
  endsAt: string;
};
let {
  anchorDate,
  events,
  locale,
  today,
  timeBasis,
  view,
  range,
  conflicts,
  conflictLabel,
  labels,
  hrefFor,
  eventHref,
}: {
  anchorDate: string;
  events: ActivityCalendarEvent[];
  locale: string;
  today: string;
  timeBasis: YoungEventTimeBasis;
  view: YoungCalendarView;
  range: YoungCalendarRange;
  conflicts: YoungCalendarConflicts;
  conflictLabel: string;
  labels: Labels;
  hrefFor: (view: YoungCalendarView, date: string) => string;
  eventHref: (event: ActivityCalendarEvent) => string;
} = $props();

const heading = $derived(youngCalendarHeading(view, anchorDate, locale));
const days = $derived(
  youngCalendarDays(view, range, events, today, timeBasis, anchorDate),
);
const agenda = $derived(youngCalendarAgenda(days, anchorDate));
const activityCopy = $derived(activityDirectoryCopy(locale));
const dayFormatter = $derived(
  createShanghaiDateTimeFormatter(locale, { day: "numeric" }),
);
const clock = $derived(
  createShanghaiDateTimeFormatter(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
);
const agendaDate = $derived(
  createShanghaiDateTimeFormatter(locale, {
    weekday: "long",
    month: "short",
    day: "numeric",
  }),
);
const weeks = $derived(
  youngCalendarWeeks(days).map((week) => ({
    days: week.days.map((day) => ({
      key: day.key,
      moreHref: hrefFor("day", day.key),
      label: dayFormatter.format(day.date),
      isToday: day.isToday,
      isMuted: day.isMuted,
      events: weekEvents(day).map((event) => ({
        href: eventHref(event),
        label: event.name,
        meta: formatClock(event),
        title: [
          event.name,
          formatTime(event),
          event.location,
          activityCopy[activityRowSource(event)],
          conflicts.has(activityRowId(event)) ? conflictLabel : null,
        ]
          .filter(Boolean)
          .join(" · "),
        badge: statusLabel(event),
        tone:
          event.sourceMissing || cancelled(event)
            ? ("neutral" as const)
            : ("primary" as const),
      })),
    })),
  })),
);

function weekEvents(day: YoungCalendarDay) {
  return [
    ...day.startingEvents,
    ...day.events
      .slice(day.startingEvents.length)
      .filter((event) => "activityId" in event),
  ];
}

function cancelled(event: ActivityCalendarEvent) {
  return "activityId" in event && event.change === "cancelled";
}

function statusLabel(event: ActivityCalendarEvent) {
  if (cancelled(event)) return activityCopy.state.cancelled;
  if (event.sourceMissing) return labels.sourceMissing;
  if (conflicts.has(activityRowId(event))) return conflictLabel;
}

function formatClock(event: ActivityCalendarEvent) {
  if ("activityId" in event && event.startDay)
    return activityCopy.timeUnspecified;
  const { startAt } = youngEventTimes(event, timeBasis);
  return startAt ? clock.format(new Date(startAt)) : "";
}

function formatTime(event: ActivityCalendarEvent) {
  return activityCardTime(
    "activityId" in event ? event : youngEventTimes(event, timeBasis),
    locale,
    labels,
  );
}

function crossesDate(event: ActivityCalendarEvent) {
  if ("activityId" in event) return noticeActivityDays(event).crossesDay;
  const { startAt: start, endAt: end } = youngEventTimes(event, timeBasis);
  // Calendar timestamps are serialized in the campus time zone.
  return Boolean(start && end && start.slice(0, 10) !== end.slice(0, 10));
}
</script>

{#snippet eventRows(items: typeof events)}
  <ul class="record-list">
    {#each items as event (activityRowId(event))}
      <li>
        <CalendarActivityCard
          {event}
          href={eventHref(event)}
          {locale}
          time={formatTime(event)}
          sourceMissingLabel={labels.sourceMissing}
          conflictLabel={conflicts.has(activityRowId(event)) ? conflictLabel : undefined}
        />
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet agendaRows(agendaDays: typeof days)}
  {#each agendaDays as day (day.key)}
    {@const limit = view === "week" ? 6 : 3}
    {@const eventsForDay = weekEvents(day)}
    <section aria-labelledby={`young-agenda-${day.key}`} class="grid min-w-0 gap-2">
      <h3 id={`young-agenda-${day.key}`} class="text-sm font-medium">
        <a class="hover:underline" href={hrefFor("day", day.key)}>{agendaDate.format(day.date)}</a>
        {#if day.isToday}<Badge variant="secondary">{labels.today}</Badge>{/if}
      </h3>
      {@render eventRows(eventsForDay.slice(0, limit))}
      {#if eventsForDay.length > limit}
        <a class="record-meta underline" href={hrefFor("day", day.key)}>
          {labels.moreEvents.replace("{count}", String(eventsForDay.length - limit))}
        </a>
      {/if}
    </section>
  {/each}
{/snippet}

<section class="grid min-w-0 gap-4">
  <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
    <h2 class="calendar-heading min-w-0 break-words">
      {heading}
      {#if view === "day" && anchorDate === today}<Badge variant="secondary">{labels.today}</Badge>{/if}
    </h2>
    <CalendarNavigation
      label={labels.viewLabel}
      previousLabel={labels.previous}
      nextLabel={labels.next}
      todayLabel={labels.today}
      previousHref={hrefFor(view, youngCalendarPreviousDate(view, anchorDate))}
      nextHref={hrefFor(view, youngCalendarNextDate(view, anchorDate))}
      todayHref={hrefFor(view, today)}
    />
  </div>

  {#if view === "day"}
    {@const selected = days[0].events}
    {@const ranges = selected.filter(crossesDate)}
    <div class="grid min-w-0 gap-4" role="region" aria-label={labels.agenda}>
      {#if !selected.length}
        <p class="record-meta">{labels.calendarEmpty}</p>
      {:else if !ranges.length}
        {@render eventRows(selected)}
      {:else}
        {@const sameDay = selected.filter((event) => !crossesDate(event))}
        {#if sameDay.length}
          <section class="grid min-w-0 gap-1">
            <h3 class="text-sm font-medium">{labels.dayTimes}</h3>
            {@render eventRows(sameDay)}
          </section>
        {/if}
        <section class="grid min-w-0 gap-1">
          <h3 class="text-sm font-medium">{labels.crossDayRanges}</h3>
          {@render eventRows(ranges)}
        </section>
      {/if}
    </div>
  {:else if view === "month" && timeBasis === "activity"}
    <YoungMonthAgenda
      {days}
      selected={agenda.current[0]}
      {labels}
      {locale}
      {eventHref}
      {conflicts}
      {conflictLabel}
      hrefFor={(day) => hrefFor("month", day)}
    />
  {:else}
    <div class="md:hidden">
      <div aria-label={labels.agenda} class="grid gap-5" role="region">
        {@render agendaRows(agenda.current)}
        {#if agenda.earlier.length}
          <Collapsible class="grid gap-3">
            <CollapsibleTrigger class={buttonVariants({ variant: "outline", class: "justify-self-start" })}>
              {labels.earlierDates}
            </CollapsibleTrigger>
            <CollapsiblePanel class="grid gap-5">{@render agendaRows(agenda.earlier)}</CollapsiblePanel>
          </Collapsible>
        {/if}
      </div>
    </div>
    <div class="hidden min-w-0 md:block">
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
    </div>
  {/if}
</section>
