<script lang="ts">
import MonthGrid from "#lib/components/calendar/MonthGrid.svelte";
import CalendarActivityCard from "@/features/activities/components/CalendarActivityCard.svelte";
import {
  activityCardTime,
  activityRowId,
  noticeActivityDays,
} from "@/features/activities/lib/directory-display";
import type { ActivityCalendarEvent } from "@/features/activities/server/directory";
import type { YoungCalendarDay } from "@/features/young/lib/young-calendar";
import type { YoungCalendarConflicts } from "@/features/young/lib/young-calendar-conflicts";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import { campusDateRange } from "@/shared/lib/campus-range";

let {
  labels,
  days,
  selected,
  locale,
  hrefFor,
  eventHref,
  conflicts,
  conflictLabel,
}: {
  labels: {
    sourceMissing: string;
    noSessions: string;
    ongoing: string;
    startsAt: string;
    endsAt: string;
  };
  days: YoungCalendarDay[];
  selected: YoungCalendarDay;
  locale: string;
  hrefFor: (day: string) => string;
  eventHref: (event: ActivityCalendarEvent) => string;
  conflicts: YoungCalendarConflicts;
  conflictLabel: string;
} = $props();
const palette = new Map([
  ["德育", "#7953a7"],
  ["智育", "#396cb4"],
  ["体育", "#25805e"],
  ["美育", "#b04d78"],
  ["劳育", "#a46518"],
]);
const en = $derived(locale === "en-us");

const monthDays = $derived(
  days.filter((day) => day.key.slice(0, 7) <= selected.key.slice(0, 7)),
);
const dayLabel = $derived(
  createShanghaiDateTimeFormatter(locale, {
    month: "long",
    day: "numeric",
    weekday: "long",
  }),
);
type Slot = { startAt: string; endAt: string | null };

function sessionsOn(event: ActivityCalendarEvent, day: Date): Slot[] {
  const { conflictIntervals, startAt, endAt } = event;
  if ("activityId" in event)
    return startAt && !noticeActivityDays(event).crossesDay
      ? [{ startAt, endAt }]
      : [];
  if (!conflictIntervals?.length) {
    // The parent already grouped events by day. A multi-day window alone
    // cannot tell us when a particular session takes place.
    return startAt &&
      (!endAt ||
        (startAt.slice(0, 10) === endAt.slice(0, 10) &&
          Date.parse(endAt) > day.getTime()))
      ? [{ startAt, endAt }]
      : [];
  }
  const start = day.getTime();
  const end = start + 86_400_000;
  return conflictIntervals.filter(
    (slot) => Date.parse(slot.startAt) < end && Date.parse(slot.endAt) > start,
  );
}

const grid = $derived(
  monthDays.map((day) => ({
    key: day.key,
    label: dayLabel.format(day.date),
    outside: day.isMuted,
    isToday: day.isToday,
    events: day.isMuted
      ? []
      : day.events
          .filter(
            (event) =>
              "activityId" in event || sessionsOn(event, day.date).length,
          )
          .map((event) => ({
            title: event.name,
            color: palette.get(event.module ?? "") ?? "var(--muted-foreground)",
          })),
  })),
);
const sessions = $derived(
  selected.events
    .flatMap((event) =>
      sessionsOn(event, selected.date).map((slot) => ({ event, slot })),
    )
    .sort((a, b) => Date.parse(a.slot.startAt) - Date.parse(b.slot.startAt)),
);
const ongoing = $derived(
  selected.events.filter((event) =>
    "activityId" in event
      ? noticeActivityDays(event).crossesDay
      : !event.conflictIntervals?.length &&
        event.startAt &&
        event.endAt &&
        event.startAt.slice(0, 10) !== event.endAt.slice(0, 10),
  ),
);

function overlaps(id: string, slot: Slot) {
  return conflicts
    .get(id)
    ?.some(
      (other) => other.startAt === slot.startAt && other.endAt === slot.endAt,
    );
}

function rangeLabel(event: ActivityCalendarEvent) {
  if ("activityId" in event) {
    const { start, end } = noticeActivityDays(event);
    if (event.startDay && event.endDay && start && end)
      return campusDateRange(start, end, locale);
    return activityCardTime(event, locale, labels);
  }
  return event.startAt && event.endAt
    ? campusDateRange(event.startAt, event.endAt, locale)
    : "";
}
</script>

{#snippet eventCard(event: ActivityCalendarEvent, slot?: Slot)}
  {@const period = "activityId" in event ? event : slot}
  <CalendarActivityCard
    {event}
    href={eventHref(event)}
    {locale}
    time={slot && period ? activityCardTime(period, locale, labels, true) : rangeLabel(event)}
    sourceMissingLabel={labels.sourceMissing}
    conflictLabel={slot && overlaps(activityRowId(event), slot) ? conflictLabel : undefined}
  />
{/snippet}

<div class="agenda calendar-month-layout">
  <section>
    <MonthGrid
      selected={selected.key}
      {hrefFor}
      weekdays={en ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["日", "一", "二", "三", "四", "五", "六"]}
      days={grid}
    />
  </section>
  <section>
    <header class="border-b pb-2">
      <h3 class="section-heading" id={`young-agenda-${selected.key}`}>
        {dayLabel.format(selected.date)}
      </h3>
    </header>
    {#if sessions.length}
      <ul class="record-list">
        {#each sessions as { event, slot } (`${activityRowId(event)}:${slot.startAt}:${slot.endAt ?? ""}`)}
          <li>{@render eventCard(event, slot)}</li>
        {/each}
      </ul>
    {:else if !ongoing.length}
      <p class="record-meta py-4">{labels.noSessions}</p>
    {/if}
    {#if ongoing.length}
      <details open={ongoing.some((event) => "activityId" in event)}>
        <summary>{labels.ongoing} · {ongoing.length}</summary>
        <ul class="record-list">
          {#each ongoing as event (activityRowId(event))}
            <li>{@render eventCard(event)}</li>
          {/each}
        </ul>
      </details>
    {/if}
  </section>
</div>

<style>
  .agenda details {
    margin-top: 1rem;
  }
  .agenda summary {
    cursor: pointer;
    font-weight: 400;
    font-size: 0.8125rem;
  }
</style>
