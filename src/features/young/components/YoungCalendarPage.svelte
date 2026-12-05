<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import YoungMonthAgenda from "./YoungMonthAgenda.svelte";
import YoungCalendar from "@/features/young/components/YoungCalendar.svelte";
import {
  fetchPersonalCalendar,
  type PersonalCalendarItem,
  PersonalCalendarRequestError,
} from "@/features/young/lib/personal-calendar-client";
import { youngCalendarConflicts } from "@/features/young/lib/young-calendar-conflicts";
import type {
  YoungCalendarEvent,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { YoungCalendarPageFilters } from "@/features/young/server/young-page-load";
import type { getYoungCalendarPageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { youngDetailHref } from "../lib/young-navigation";
import YoungSourceNote from "./YoungSourceNote.svelte";

type Props = {
  readOnly?: boolean;
  referenceNow?: string;
  demoCalendarItems?: PersonalCalendarItem[];
  anchorDate: string;
  copy: ReturnType<typeof getYoungCalendarPageCopy>;
  data: YoungCalendarEvent[];
  filters: YoungCalendarPageFilters;
  locale: string;
  range: { start: string; end: string };
  source: YoungSourceFreshness;
  unknownDateCount: number;
  view: "day" | "week" | "month";
};

let {
  readOnly = false,
  referenceNow,
  demoCalendarItems,
  anchorDate,
  copy,
  data,
  filters,
  locale,
  range,
  source,
  unknownDateCount,
  view,
}: Props = $props();

const youngCopy = $derived(copy.youngEvents);
const shellViewer = getShellViewer();
const viewerId = $derived($shellViewer.viewer?.id ?? null);
const viewerStatus = $derived($shellViewer.status);
let conflictIds = $state<Set<string>>(new Set());
let conflictStatus = $state<"loading" | "ready" | "signin" | "failed">(
  "loading",
);
$effect(() => {
  const currentEvents = data;
  const currentRange = range;
  const basis = filters.timeBasis;
  const controller = new AbortController();
  conflictIds = new Set();
  if (basis !== "activity") return;
  if (readOnly) {
    conflictIds = youngCalendarConflicts(
      currentEvents,
      demoCalendarItems ?? [],
    );
    conflictStatus = "ready";
    return;
  }
  conflictStatus = "loading";
  if (viewerStatus === "loading") return;
  if (viewerStatus === "error") {
    conflictStatus = "failed";
    return;
  }
  if (!viewerId) {
    conflictStatus = "signin";
    return;
  }
  void fetchPersonalCalendar(
    currentRange.start,
    currentRange.end,
    controller.signal,
  )
    .then((items) => {
      if (controller.signal.aborted) return;
      conflictIds = youngCalendarConflicts(currentEvents, items);
      conflictStatus = "ready";
    })
    .catch((error) => {
      if (controller.signal.aborted) return;
      conflictStatus =
        error instanceof PersonalCalendarRequestError && error.status === 401
          ? "signin"
          : "failed";
    });
  return () => controller.abort();
});

const calendarHref = $derived.by(() => {
  const currentFilters = filters;
  return function calendarHref(
    targetView: "day" | "week" | "month",
    date: string,
  ) {
    const params = new URLSearchParams({ view: targetView, date });
    for (const key of ["search", "module", "activityLevel"] as const) {
      if (currentFilters[key]) params.set(key, currentFilters[key]);
    }
    if (currentFilters.active != null)
      params.set("active", String(currentFilters.active));
    if (currentFilters.category)
      params.set("category", currentFilters.category);
    if (currentFilters.organizerId)
      params.set("organizerId", currentFilters.organizerId);
    if (currentFilters.timeBasis !== "activity")
      params.set("timeBasis", currentFilters.timeBasis);
    return `/catalog/young-events/calendar?${params.toString()}`;
  };
});

function unknownDatesHref() {
  const params = new URLSearchParams({
    dateUnknown: "true",
    timeBasis: filters.timeBasis,
  });
  for (const key of ["search", "module", "activityLevel"] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (filters.organizerId) params.set("organizerId", filters.organizerId);
  if (filters.category) params.set("category", filters.category);
  if (filters.active != null) params.set("active", String(filters.active));
  return `/catalog/young-events?${params}`;
}

const calendarLabels = $derived({
  agenda: youngCopy.agenda,
  viewLabel: copy.workspace.calendarViewLabel,
  earlierDates: youngCopy.earlierDates,
  day: youngCopy.day,
  month: youngCopy.month,
  moreEvents: youngCopy.moreEvents,
  next:
    view === "day"
      ? copy.workspace.calendarDay.next
      : view === "week"
        ? copy.workspace.calendarWeek.next
        : copy.sectionDetail.nextMonth,
  previous:
    view === "day"
      ? copy.workspace.calendarDay.prev
      : view === "week"
        ? copy.workspace.calendarWeek.prev
        : copy.sectionDetail.previousMonth,
  today: youngCopy.today,
  week: youngCopy.week,
  calendarEmpty: youngCopy.calendarEmpty,
  dayTimes: youngCopy.dayTimes,
  crossDayRanges: youngCopy.crossDayRanges,
  startsAt: youngCopy.startsAt,
  endsAt: youngCopy.endsAt,
});
</script>

{#snippet calendarFooter()}
  <YoungSourceNote labels={youngCopy} {source} />
{/snippet}

<CollectionPage
  footer={calendarFooter}
  title={youngCopy.calendarTitle}
>
    <div class="grid gap-3">
      {#if unknownDateCount > 0}
        <p class="text-sm text-muted-foreground" data-testid="young-calendar-unknown-dates">
          <a class="underline underline-offset-4" href={unknownDatesHref()}>
            {unknownDateCount} {youngCopy.unknownDates}
          </a>
        </p>
      {/if}
    {#if filters.timeBasis === "activity" && view === "month"}
      <YoungMonthAgenda {anchorDate} events={data} {locale} {conflictIds} conflictLabel={youngCopy.workspace.conflict}
        today={referenceNow?.slice(0,10) ?? new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Shanghai", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date())}
        hrefFor={(date) => calendarHref("month", date)} eventHref={(event) => youngDetailHref(event.youngId)} />
    {:else}
    <YoungCalendar {referenceNow}
      {conflictIds}
      conflictLabel={youngCopy.workspace.conflict}
      {anchorDate}
      eventHref={(event) => youngDetailHref(event.youngId)}
      events={data}
      hrefFor={calendarHref}
      labels={calendarLabels}
      {locale}
      timeBasis={filters.timeBasis}
      {view}
    />
    {/if}
    {#if filters.timeBasis === "activity"}
      <p class="text-right text-xs text-muted-foreground" aria-live="polite" data-testid="young-calendar-conflict-status">
        {#if conflictStatus === "loading"}{youngCopy.conflictLoading}
        {:else if conflictStatus === "signin"}<a class="underline" href={`/account/sign-in?callbackUrl=${encodeURIComponent(calendarHref(view, anchorDate))}`}>{youngCopy.conflictSignin}</a>
        {:else if conflictStatus === "failed"}{youngCopy.conflictUnavailable}
        {:else}{youngCopy.conflictScope}{/if}
      </p>
    {/if}
    </div>
</CollectionPage>
