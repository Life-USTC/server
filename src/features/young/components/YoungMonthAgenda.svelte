<script lang="ts">
  import type { YoungCalendarEvent } from "../server/young-event-service";
  let {
    events,
    anchorDate,
    today,
    locale,
    hrefFor,
    eventHref,
    conflictIds,
    conflictLabel,
  }: {
    events: YoungCalendarEvent[];
    anchorDate: string;
    today: string;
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
      new Date(
        Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1),
      ),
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
      : e.startAt &&
          (!e.endAt || e.startAt.slice(0, 10) === e.endAt.slice(0, 10))
        ? [{ startAt: e.startAt, endAt: e.endAt }]
        : [];
    return slots
      .filter(
        (s) =>
          Date.parse(s.startAt) < end &&
          (s.endAt
            ? Date.parse(s.endAt) > start
            : Date.parse(s.startAt) >= start),
      )
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  }
  const groups = $derived.by(() => {
    const rows = events
      .map((e) => ({ e, t: times(e, anchorDate) }))
      .filter((r) => r.t.length)
      .sort((a, b) => Date.parse(a.t[0].startAt) - Date.parse(b.t[0].startAt));
    return [
      ...new Set([
        ...Object.keys(palette),
        ...rows.map((r) => r.e.module || other),
      ]),
    ]
      .map((name) => ({
        name,
        rows: rows.filter((r) => (r.e.module || other) === name),
      }))
      .filter((g) => g.rows.length);
  });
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

<div class="agenda">
  <section class="month">
    <header>
      <h2>{label(anchorDate, { year: "numeric", month: "long" })}</h2>
      <nav>
        <a
          href={hrefFor(month(-1))}
          aria-label={en ? "Previous month" : "上个月"}
        >
          ‹
        </a><a href={hrefFor(today)}>{en ? "Today" : "今天"}</a><a
          href={hrefFor(month(1))}
          aria-label={en ? "Next month" : "下个月"}
        >
          ›
        </a>
      </nav>
    </header>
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
  <section>
    <header>
      <h2>
        {label(anchorDate, { month: "long", day: "numeric", weekday: "long" })}
      </h2>
    </header>
    {#each groups as g}<h3>
        <i style:background={palette[g.name] || "gray"}></i>{g.name}
      </h3>
      {#each g.rows as row}<a class="row" href={eventHref(row.e)}>
          <span class="time">
            {#each row.t as t}<span>
                {clock(t.startAt)}{t.endAt ? "–" + clock(t.endAt) : ""}
              </span>{/each}
          </span><span>
            <strong>{row.e.name}</strong>{#if row.e.location}<small>
                {row.e.location}
              </small>{/if}{#if conflictIds.has(row.e.youngId)}<small>
                {conflictLabel}
              </small>{/if}
          </span>
        </a>{/each}{/each}
    {#if !groups.length}<p>
        {en ? "No scheduled sessions" : "当天暂无定时场次"}
      </p>{/if}
    {#if ongoing.length}<details>
        <summary>
          {en ? "Ongoing" : "持续进行中"} · {ongoing.length}
        </summary>{#each ongoing as e}<a class="row" href={eventHref(e)}>
            <span class="time">
              {e.startAt?.slice(5, 10)}–{e.endAt?.slice(5, 10)}
            </span><strong>{e.name}</strong>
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
  nav,
  h3,
  .dots {
    display: flex;
    align-items: center;
  }
  .agenda header {
    justify-content: space-between;
    gap: 0.5rem;
  }
  .agenda h2 {
    font-size: 1rem;
    font-weight: 600;
    margin: 0;
  }
  .agenda a {
    color: inherit;
    text-decoration: none;
  }
  .agenda nav a {
    display: grid;
    place-items: center;
    min-width: 2.75rem;
    min-height: 2.75rem;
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
    min-height: 2.75rem;
    border-radius: 0.4rem;
    font-variant-numeric: tabular-nums;
  }
  .day:hover,
  nav a:hover {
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
  .dots i,
  h3 i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }
  .selected i {
    outline: 1px solid #ffffff88;
  }
  .agenda h3 {
    gap: 0.5rem;
    font-size: 0.85rem;
    margin: 1rem 0 0.25rem;
  }
  .agenda h3 i {
    width: 8px;
    height: 8px;
  }
  .row {
    padding: 0.65rem 0;
    display: grid;
    grid-template-columns: 7.4rem 1fr;
    gap: 0.65rem;
    border-top: 1px solid var(--border, #ddd);
  }
  .row:hover strong {
    text-decoration: underline;
  }
  .time,
  small {
    font-size: 0.81rem;
    color: var(--muted-foreground, #595d63);
  }
  .time {
    font-variant-numeric: tabular-nums;
  }
  .time span,
  small,
  strong {
    display: block;
  }
  .row strong {
    font-weight: 550;
    font-size: 0.93rem;
  }
  .agenda details {
    margin-top: 1rem;
  }
  .agenda summary {
    cursor: pointer;
    font-weight: 550;
    font-size: 0.9rem;
  }
  @media (max-width: 600px) {
    .agenda section {
      padding: 0.85rem;
    }
    .row {
      grid-template-columns: 5.5rem 1fr;
    }
  }
</style>
