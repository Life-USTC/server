<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import CalendarNavigation from "#lib/components/calendar/CalendarNavigation.svelte";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";
import MonthGrid from "#lib/components/calendar/MonthGrid.svelte";
import {
  addCampusMonths,
  campusMonthGridKeys,
  formatCampusDate,
} from "@/lib/time/campus-date";
import { formatMessage } from "@/shared/lib/format-message";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
const { labels, locale, exams, today } = $derived(data);
const month = $derived(data.date.slice(0, 7));
const selected = $derived(
  page.shallow?.url.searchParams.get("date") ?? data.date,
);
const agenda = $derived(exams[selected] ?? []);
const sharedSemester = $derived(
  agenda.every((exam) => exam.semester === agenda[0].semester)
    ? agenda[0]?.semester
    : null,
);
const monthLabel = $derived(
  formatCampusDate(data.date, month, locale, {
    year: "numeric",
    month: "long",
  }),
);
const weekdays = $derived(
  locale === "en-us"
    ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    : ["日", "一", "二", "三", "四", "五", "六"],
);

function dayLabel(day: string, count: number) {
  const date = formatCampusDate(day, day, locale, {
    month: "short",
    day: "numeric",
    weekday: "long",
  });
  const total =
    count === 1 ? labels.single : formatMessage(labels.count, { count });
  return `${date} · ${total}`;
}

const days = $derived(
  campusMonthGridKeys(month)
    .filter((week) => week.some((day) => day.startsWith(month)))
    .flat()
    .map((key) => {
      const items = exams[key] ?? [];
      return {
        key,
        outside: !key.startsWith(month),
        isToday: key === today,
        label: dayLabel(key, items.length),
        compactLabel: items.length ? String(items.length) : "",
        events: items.map(({ title }) => ({
          title,
          color: "var(--primary-text)",
        })),
      };
    }),
);

function selectDay(day: string) {
  return goto(`?date=${day}`, {
    shallow: day.startsWith(month),
    replace: true,
    reset: false,
    state: page.state,
  });
}
</script>

<CollectionPage title={labels.title}>
  <div class="@container/calendar grid min-w-0 gap-3 sm:gap-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="section-heading" aria-live="polite">{monthLabel}</h2>
      <CalendarNavigation
        label={labels.navigation}
        previousLabel={labels.previous}
        nextLabel={labels.next}
        todayLabel={labels.today}
        previousHref={`?date=${addCampusMonths(month, -1)}-01`}
        nextHref={`?date=${addCampusMonths(month, 1)}-01`}
        todayHref={`?date=${today}`}
      />
    </div>
    <div class="calendar-month-layout">
      <MonthGrid {days} {weekdays} {selected} onselect={selectDay} />
      <section class="min-w-0" aria-labelledby="exam-day">
        <header class="flex flex-wrap items-baseline gap-x-2 border-b pb-2">
          <h2 id="exam-day" class="section-heading" aria-live="polite">
            <time datetime={selected}>{dayLabel(selected, agenda.length)}</time>
          </h2>
          {#if sharedSemester}<span class="record-meta">{sharedSemester}</span>{/if}
        </header>
        <div class="pt-2">
          <DayTimeline
            items={agenda}
            {locale}
            emptyLabel={Object.keys(exams).length ? labels.empty : labels.emptyMonth}
          >
            {#snippet itemContent(exam)}
              <span class="record-title">{exam.title}</span>
              <span class="record-meta">{[
                exam.code,
                exam.type,
                exam.sectionCount > 1 && formatMessage(labels.sections, { count: exam.sectionCount }),
                !sharedSemester && exam.semester,
              ].filter(Boolean).join(" · ")}</span>
            {/snippet}
          </DayTimeline>
        </div>
      </section>
    </div>
  </div>
</CollectionPage>
