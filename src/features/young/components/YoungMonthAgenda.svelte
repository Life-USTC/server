<script lang="ts">
import type { YoungCalendarEvent } from "../server/young-event-service";

let {
  events,
  anchorDate,
  locale,
  hrefFor,
  eventHref,
  conflictIds,
  conflictLabel,
}: {
  events: YoungCalendarEvent[];
  anchorDate: string;
  locale: string;
  hrefFor: (day: string) => string;
  eventHref: (event: YoungCalendarEvent) => string;
  conflictIds: Set<string>;
  conflictLabel: string;
} = $props();
const palette: Record<string, string> = {
  德: "#7953a7",
  智: "#396cb4",
  体: "#25805e",
  美: "#b04d78",
  劳: "#a46518",
};
const en = $derived(locale === "en-us");
const date = (key: string) => new Date(key + "T00:00:00Z");
const key = (d: Date) => d.toISOString().slice(0, 10);
const first = $derived(date(anchorDate.slice(0, 7) + "-01"));
function month(offset: number) {
  return key(
    new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1)),
  );
}
const days = $derived(
  Array.from(
    { length: new Date(date(month(1)).getTime() - 86400000).getUTCDate() },
    (_, i) => anchorDate.slice(0, 8) + String(i + 1).padStart(2, "0"),
  ),
);
function label(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone: "UTC",
  }).format(date(day));
}
const other = $derived(en ? "Other" : "未分类");
function times(e: YoungCalendarEvent, day: string) {
  const start = Date.parse(day + "T00:00:00+08:00"),
    end = start + 86400000;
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
    .flatMap((event) =>
      times(event, anchorDate).map((slot) => ({ event, slot })),
    )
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
      Date.parse(e.endAt) > Date.parse(anchorDate + "T00:00:00+08:00"),
  ),
);
function clock(stamp: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(stamp));
}
</script>

{#snippet eventInfo(event: YoungCalendarEvent, showDetails = false)}
    <span class="tag" class:circle={Object.hasOwn(palette, event.module ?? "")} style:--tag-color={palette[event.module ?? ""] || "var(--muted-foreground)"}>{event.module || other}</span>
    <span class="event-copy">
      <span class="title" title={event.name}>{event.name}</span>
      {#if showDetails && event.location}<small>{event.location}</small>{/if}
      {#if showDetails && conflictIds.has(event.youngId)}<small>{conflictLabel}</small>{/if}
    </span>
{/snippet}

<div class="agenda">
  <section class="month" data-testid="young-calendar-grid">
    <div class="grid">
      {#each en ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["日", "一", "二", "三", "四", "五", "六"] as w}<small>
          {w}
        </small>{/each}
      {#each Array(first.getUTCDay()) as _}<span></span>{/each}
      {#each days as day}<a
          class="day"
          class:selected={day === anchorDate}
          aria-current={day === anchorDate ? "date" : undefined}
          aria-label={label(day, { month: "long", day: "numeric" })}
          href={hrefFor(day)}
        >
          {Number(day.slice(-2))}<span class="dots">
            {#each [...new Set(events
                  .filter((e) => times(e, day).length)
                  .map((e) => e.module || other))] as m}<i
                style:background={palette[m] || "gray"}
              ></i>{/each}
          </span>
        </a>{/each}
    </div>
  </section>
  <section data-testid="young-calendar-agenda">
    <header>
      <h3 id={"young-agenda-" + anchorDate}>
        {label(anchorDate, { month: "long", day: "numeric", weekday: "long" })}
      </h3>
    </header>
    {#each sessions as { event, slot }}
      <a class="row" href={eventHref(event)}>
        <span class="time"><time datetime={slot.startAt}>{clock(slot.startAt)}</time>{slot.endAt ? "–" + clock(slot.endAt) : ""}</span>
        <span class="event-info">
          {@render eventInfo(event, true)}
        </span>
      </a>
    {/each}
    {#if events.length && !sessions.length}<p>
        {en ? "No scheduled sessions" : "当天暂无定时场次"}
      </p>{/if}
    {#if ongoing.length}<details>
        <summary>
          {en ? "Ongoing" : "持续进行中"} · {ongoing.length}
        </summary>{#each ongoing as e}<a class="row" href={eventHref(e)}>
            <span class="time">
              {e.startAt?.slice(5, 10)}–{e.endAt?.slice(5, 10)}
            </span><span class="event-info">{@render eventInfo(e)}</span>
          </a>{/each}
      </details>{/if}
  </section>
</div>

<style>
  .agenda {
    max-width: 50rem;
    width: 100%;
    display: grid;
    gap: 1rem;
  }
  .agenda section {
    background: var(--card, #fff);
    border: 1px solid var(--border, #ddd);
    border-radius: 0.8rem;
    padding: 1rem 1.25rem;
  }
  .agenda header,
  .dots {
    display: flex;
    align-items: center;
  }
  .agenda header {
    justify-content: space-between;
    gap: 0.5rem;
  }
  .agenda header h3 {
    font-size: 0.9375rem;
    font-weight: 500;
    margin: 0;
  }
  .agenda a {
    color: inherit;
    text-decoration: none;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    text-align: center;
  }
  .grid small {
    padding: 0.4rem;
  }
  .day {
    display: grid;
    align-content: center;
    justify-items: center;
    font-size: 0.875rem;
    min-height: 2.75rem;
    border-radius: 0.4rem;
    font-variant-numeric: tabular-nums;
  }
  .day:hover {
    background: var(--muted, #eee);
  }
  .day.selected {
    background: var(--foreground, #252525);
    color: var(--background, white);
  }
  .dots {
    height: 0.45rem;
    gap: 2px;
  }
  .dots i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .selected i {
    outline: 1px solid #ffffff88;
  }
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
    font-size: 0.75rem;
    color: var(--muted-foreground);
  }
  .tag.circle {
    display: inline-grid;
    place-items: center;
    box-sizing: border-box;
    width: 1.25rem;
    height: 1.25rem;
    line-height: 1;
    border-radius: 50%;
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
    grid-template-columns: 7.4rem minmax(0, 1fr);
    gap: 0.65rem;
    border-top: 1px solid var(--border, #ddd);
  }
  .row:hover .title {
    text-decoration: underline;
  }
  .time,
  small {
    font-size: 0.75rem;
    color: var(--muted-foreground, #595d63);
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
    .agenda section {
      padding: 0.85rem;
    }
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
