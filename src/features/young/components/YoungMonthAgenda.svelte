<script lang="ts">
import MonthGrid from "#lib/components/calendar/MonthGrid.svelte";
import ModelLabel from "#lib/components/ModelLabel.svelte";
import { Badge } from "#lib/components/ui/badge/index.js";
import { activityDirectoryCopy } from "@/features/activities/lib/directory-copy";
import {
  activityRowId,
  noticeActivityDays,
  noticeActivityTime,
  noticeClockLabel,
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
  labels: { otherModule: string; noSessions: string; ongoing: string };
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
const activityCopy = $derived(activityDirectoryCopy(locale));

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
const clock = $derived(
  createShanghaiDateTimeFormatter(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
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
    return noticeActivityTime(event, locale);
  }
  return event.startAt && event.endAt
    ? campusDateRange(event.startAt, event.endAt, locale)
    : "";
}
</script>

{#snippet eventInfo(event: ActivityCalendarEvent, slot?: Slot)}
  {@const color = palette.get(event.module ?? "")}
  <span class="tag" class:standard={!!color} style:--tag-color={color}>
    {event.module || ("activityId" in event ? activityCopy.notice : labels.otherModule)}
  </span>
  <span class="event-copy">
    <span class="title"><ModelLabel model="activity">{event.name}</ModelLabel></span>
    {#if (slot || "activityId" in event) && event.location}<small>{event.location}</small>{/if}
    {#if "activityId" in event && event.change === "cancelled"}
      <Badge variant="destructive">{activityCopy.state.cancelled}</Badge>
    {/if}
    {#if slot && overlaps(activityRowId(event), slot)}
      <Badge variant="secondary" class="h-auto max-w-full justify-self-start whitespace-normal">
        {conflictLabel}
      </Badge>
    {/if}
  </span>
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
    {#each sessions as { event, slot } (`${activityRowId(event)}:${slot.startAt}:${slot.endAt ?? ""}`)}
      <a class="row" href={eventHref(event)}>
        <span class="time">
          {#if "activityId" in event && (event.startDay || event.endDay)}
            {noticeClockLabel(event, locale)}
          {:else}
            <time datetime={slot.startAt}>{clock.format(new Date(slot.startAt))}</time>{#if slot.endAt}–<time datetime={slot.endAt}>{clock.format(new Date(slot.endAt))}</time>{/if}
          {/if}
        </span>
        <span class="event-info">{@render eventInfo(event, slot)}</span>
      </a>
    {:else}
      {#if !ongoing.length}<p class="record-meta py-4">{labels.noSessions}</p>{/if}
    {/each}
    {#if ongoing.length}
      <details open={ongoing.some((event) => "activityId" in event)}>
        <summary>{labels.ongoing} · {ongoing.length}</summary>
        {#each ongoing as event (activityRowId(event))}
          <a class="row" href={eventHref(event)}>
            <span class="time">{rangeLabel(event)}</span>
            <span class="event-info">{@render eventInfo(event)}</span>
          </a>
        {/each}
      </details>
    {/if}
  </section>
</div>

<style>
  .agenda section {
    min-width: 0;
    container-type: inline-size;
  }
  .agenda a {
    color: inherit;
    text-decoration: none;
  }
  .event-info {
    display: grid;
    min-width: 0;
    overflow-wrap: anywhere;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: 0.375rem;
  }
  .event-copy {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
  }
  .tag {
    justify-self: start;
    max-width: 5rem;
    overflow-wrap: anywhere;
    font-size: 0.75rem;
    color: var(--muted-foreground);
  }
  .tag.standard {
    padding: 0.125rem 0.375rem;
    line-height: 1.25;
    white-space: nowrap;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--tag-color) 45%, transparent);
    background: color-mix(in srgb, var(--tag-color) 12%, transparent);
    color: inherit;
  }
  .row {
    box-sizing: border-box;
    min-height: 3.75rem;
    align-items: center;
    padding: 0.5rem 0;
    display: grid;
    grid-template-columns: 5rem minmax(0, 1fr);
    gap: 0.65rem;
    border-bottom: 1px solid var(--border);
  }
  .row:hover .title {
    text-decoration: underline;
  }
  .time,
  small {
    font-size: 0.8125rem;
    color: var(--muted-foreground);
  }
  .time {
    overflow-wrap: anywhere;
    line-height: 1.25rem;
    font-variant-numeric: tabular-nums;
  }
  small {
    display: block;
  }
  .row .title {
    overflow-wrap: anywhere;
    font-weight: 400;
    font-size: 0.875rem;
    line-height: 1.4;
  }
  .agenda details {
    margin-top: 1rem;
  }
  .agenda summary {
    cursor: pointer;
    font-weight: 400;
    font-size: 0.8125rem;
  }
  @container (width < 19rem) {
    .row {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.25rem;
    }
  }
</style>
