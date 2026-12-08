<script lang="ts">
import DayTimeline from "@/lib/components/calendar/DayTimeline.svelte";
import type { CalendarTone } from "@/lib/components/calendar/types";
import {
  addCampusDays,
  formatCampusDate,
  resolveCampusDate,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import type { SectionCalendarEvent } from "../lib/calendar";
import { formatTime } from "../lib/date-display";
import type {
  SectionDetailPageData,
  SectionHomework,
} from "../lib/section-detail-controller-types";
import { sectionDetailHomeworkPath } from "../lib/section-detail-tab";

type Copy = SectionDetailPageData["copy"]["sectionDetail"];

let {
  events,
  homeworks,
  sectionCopy,
  locale,
  jwId,
  today,
  scheduleLoading,
  scheduleFailed,
  homeworkLoading,
  homeworkFailed,
  retry,
}: {
  events: SectionCalendarEvent[];
  homeworks: SectionHomework[];
  sectionCopy: Copy;
  locale: string;
  jwId: string | number;
  today: string;
  scheduleLoading: boolean;
  scheduleFailed: boolean;
  homeworkLoading: boolean;
  homeworkFailed: boolean;
  retry: () => void;
} = $props();

const sectionPath = $derived(`/catalog/sections/${jwId}/schedule`);
const weekEnd = $derived(addCampusDays(today, 7));

type AgendaItem = {
  key: string;
  date: string;
  meta: string;
  order: number;
  title: string;
  href: string;
  place?: string;
  tone: CalendarTone;
};

function calendarItem(event: SectionCalendarEvent): AgendaItem {
  const [meta, ...place] = event.meta.split(" · ");
  const exam = event.kind === "exam";
  return {
    key: event.id,
    date: event.dateKey ?? "",
    meta,
    order: event.sortValue,
    title:
      exam && event.title !== sectionCopy.examEvent
        ? `${sectionCopy.examEvent} · ${event.title}`
        : event.title,
    place: place.join(" · "),
    href: `${sectionPath}#${exam ? event.id : "calendar"}`,
    tone: exam ? "warning" : "primary",
  };
}

function groupByDate(items: AgendaItem[]) {
  const byDate = new Map<string, AgendaItem[]>();
  for (const item of items) {
    const day = byDate.get(item.date);
    if (day) day.push(item);
    else byDate.set(item.date, [item]);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a || "9999").localeCompare(b || "9999"))
    .map(([key, day]) => ({
      key,
      label: formatCampusDate(key, sectionCopy.agendaUndated, locale, {
        month: "short",
        day: "numeric",
        weekday: "short",
      }),
      items: [...day].sort((a, b) => a.order - b.order),
    }));
}

const weeklyDays = $derived(
  groupByDate(
    events
      .filter(
        (event) =>
          event.kind === "class" &&
          event.dateKey &&
          event.dateKey >= today &&
          event.dateKey < weekEnd,
      )
      .map(calendarItem),
  ),
);

const examDays = $derived.by(() => {
  const now = new Date();
  const todayKey = toCampusDateKey(now) ?? today;
  const exams = events
    .filter((event) => {
      if (event.kind !== "exam") return false;
      if (!event.dateKey || event.dateKey > todayKey) return true;
      if (event.dateKey < todayKey) return false;
      return (
        event.endTime == null ||
        Date.parse(`${event.dateKey}T${formatTime(event.endTime)}:00+08:00`) >
          now.getTime()
      );
    })
    .map(calendarItem);
  return groupByDate(exams);
});

const homeworkDays = $derived.by(() => {
  const now = new Date();
  const assignments = homeworks.flatMap((homework): AgendaItem[] => {
    const deadline = resolveCampusDate(homework.submissionDueAt);
    if (homework.completion?.completedAt || (deadline && deadline <= now))
      return [];
    const meta = formatCampusDate(deadline, "", locale, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    return [
      {
        key: `homework-${homework.id}`,
        date: toCampusDateKey(deadline) ?? "",
        meta,
        order: meta ? Number(meta.replace(":", "")) : Number.MAX_SAFE_INTEGER,
        title: `${sectionCopy.routeTabs.homework} · ${homework.title}`,
        href: sectionDetailHomeworkPath(jwId, { homeworkId: homework.id }),
        tone: "info",
      },
    ];
  });
  return groupByDate(assignments);
});
</script>

{#snippet timelineDays(days: typeof weeklyDays)}
  {#each days as day (day.key)}
    <section class="border-t pt-3">
      <h3 class="text-sm font-medium text-muted-foreground">{day.label}</h3>
      <DayTimeline items={day.items} {locale} emptyLabel="" />
    </section>
  {/each}
{/snippet}

{#snippet agendaDays(days: typeof weeklyDays, empty: string, loading: boolean, failed: boolean)}
  {@render timelineDays(days)}
  {#if loading}
    <p class="record-meta" role="status">{sectionCopy.agendaLoading}</p>
  {:else if !days.length && !failed}
    <p class="record-meta">{empty}</p>
  {/if}
{/snippet}

<div class="grid min-w-0 gap-6">
  {#if examDays.length}
    <section class="grid gap-2" aria-labelledby="section-exam-schedule-heading">
      <h2 id="section-exam-schedule-heading" class="section-heading">{sectionCopy.upcomingExams}</h2>
      {@render timelineDays(examDays)}
    </section>
  {/if}
  <section class="grid gap-2" aria-busy={scheduleLoading}>
    <h2 class="section-heading">{sectionCopy.weeklySchedule}</h2>
    {@render agendaDays(weeklyDays, sectionCopy.noClassesThisWeek, scheduleLoading, scheduleFailed)}
  </section>
  <section class="grid gap-2" aria-busy={homeworkLoading}>
    <h2 class="section-heading">{sectionCopy.pendingHomework}</h2>
    {@render agendaDays(homeworkDays, sectionCopy.noPendingHomework, homeworkLoading, homeworkFailed)}
    {#if homeworkFailed}
      <p class="record-meta" role="alert">{sectionCopy.operationFailed}
        <button type="button" class="min-h-8 text-primary-text underline" onclick={retry}>{sectionCopy.pleaseRetry}</button>
      </p>
    {/if}
  </section>
</div>
