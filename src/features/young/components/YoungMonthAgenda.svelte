<script lang="ts">
import { parseDate } from "@internationalized/date";
import MonthGrid from "#lib/components/calendar/MonthGrid.svelte";
import type { YoungCalendarDay } from "@/features/young/lib/young-calendar";
import { APP_TIME_ZONE } from "@/lib/time/parse-date-input";
import { createShanghaiDateTimeFormatter } from "@/lib/time/shanghai-format";
import type { YoungCalendarEvent } from "../server/young-event-service";

let {
  events,
  days,
  anchorDate,
  locale,
  hrefFor,
  eventHref,
  conflictIds,
  conflictLabel,
}: {
  events: YoungCalendarEvent[];
  days: YoungCalendarDay[];
  anchorDate: string;
  locale: string;
  hrefFor: (day: string) => string;
  eventHref: (event: YoungCalendarEvent) => string;
  conflictIds: Set<string>;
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
const anchor = $derived(parseDate(anchorDate).toDate(APP_TIME_ZONE));
const monthDays = $derived(
  days.filter((day) => day.key.slice(0, 7) <= anchorDate.slice(0, 7)),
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
const other = $derived(en ? "Other" : "未分类");
function times(e: YoungCalendarEvent, day: Date) {
  const start = day.getTime();
  const end = start + 86_400_000;
  const slots = e.conflictIntervals?.length
    ? e.conflictIntervals
    : e.startAt && (!e.endAt || e.startAt.slice(0, 10) === e.endAt.slice(0, 10))
      ? [{ startAt: e.startAt, endAt: e.endAt }]
      : [];
  return slots.filter(
    (slot) =>
      Date.parse(slot.startAt) < end &&
      (slot.endAt
        ? Date.parse(slot.endAt) > start
        : Date.parse(slot.startAt) >= start),
  );
}
const sessions = $derived(
  events
    .flatMap((event) => times(event, anchor).map((slot) => ({ event, slot })))
    .sort((a, b) => Date.parse(a.slot.startAt) - Date.parse(b.slot.startAt)),
);
const ongoing = $derived(
  events.filter(
    (e) =>
      !e.conflictIntervals?.length &&
      e.startAt &&
      e.endAt &&
      e.startAt.slice(0, 10) !== e.endAt.slice(0, 10) &&
      e.startAt.slice(0, 10) <= anchorDate &&
      Date.parse(e.endAt) > anchor.getTime(),
  ),
);
</script>

{#snippet eventInfo(event: YoungCalendarEvent, showDetails = false)}
    {@const color = palette.get(event.module ?? "")}
    <span class="tag" class:standard={!!color} style:--tag-color={color}>
      {event.module || other}
    </span>
    <span class="event-copy">
      <span class="title" title={event.name}>{event.name}</span>
      {#if showDetails && event.location}<small>{event.location}</small>{/if}
      {#if showDetails && conflictIds.has(event.youngId)}<small>{conflictLabel}</small>{/if}
    </span>
{/snippet}

<div class="agenda calendar-month-layout">
  <section >
    <MonthGrid selected={anchorDate} {hrefFor}
      weekdays={en ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["日", "一", "二", "三", "四", "五", "六"]}
      days={monthDays.map(day => ({
        key: day.key,
        label: dayLabel.format(day.date),
        outside: day.isMuted,
        isToday: day.isToday,
        events: day.isMuted ? [] : events.filter(event => times(event, day.date).length).map(event => ({
          title: event.name,
          color: palette.get(event.module ?? "") ?? "var(--muted-foreground)",
        })),
      }))} />
  </section>
  <section >
    <header class="border-b pb-2">
      <h3 class="section-heading" id={"young-agenda-" + anchorDate}>
        {dayLabel.format(anchor)}
      </h3>
    </header>
    {#each sessions as { event, slot } (slot)}
      <a class="row" href={eventHref(event)}>
        <span class="time"><time datetime={slot.startAt}>{clock.format(new Date(slot.startAt))}</time>{slot.endAt ? "–" + clock.format(new Date(slot.endAt)) : ""}</span>
        <span class="event-info">
          {@render eventInfo(event, true)}
        </span>
      </a>
    {/each}
    {#if !sessions.length}<p class="record-meta py-4">
        {en ? "No scheduled sessions" : "当天暂无定时场次"}
      </p>{/if}
    {#if ongoing.length}<details>
        <summary>
          {en ? "Ongoing" : "持续进行中"} · {ongoing.length}
        </summary>{#each ongoing as e (e.youngId)}<a class="row" href={eventHref(e)}>
            <span class="time">
              {e.startAt?.slice(5, 10)}–{e.endAt?.slice(5, 10)}
            </span><span class="event-info">{@render eventInfo(e)}</span>
          </a>{/each}
      </details>{/if}
  </section>
</div>

<style>
  .agenda section { min-width:0; }
  .agenda a { color:inherit; text-decoration:none; }
  .event-info {
    display: grid;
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
  @media (max-width: 600px) {
    .row {
      grid-template-columns: 5rem minmax(0, 1fr);
      gap: 0.5rem;
    }
    .row .title {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
</style>
