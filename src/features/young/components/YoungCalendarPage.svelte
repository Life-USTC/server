<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { personalCalendar } from "@/features/calendar/lib/personal-calendar.svelte";
import YoungCalendar from "@/features/young/components/YoungCalendar.svelte";
import { youngCalendarConflicts } from "@/features/young/lib/young-calendar-conflicts";
import type {
  YoungCalendarEvent,
  YoungSourceFreshness,
} from "@/features/young/server/young-event-service";
import type { YoungCalendarPageFilters } from "@/features/young/server/young-page-load";
import type { getYoungCalendarPageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { youngDetailHref } from "../lib/young-navigation";

type Props = {
  today: string;
  anchorDate: string;
  copy: ReturnType<typeof getYoungCalendarPageCopy>;
  data: YoungCalendarEvent[];
  filters: YoungCalendarPageFilters;
  locale: string;
  range: { start: string; end: string };
  source: YoungSourceFreshness;
  view: "day" | "week" | "month";
};

let { today, anchorDate, copy, data, filters, locale, range, view }: Props =
  $props();

const youngCopy = $derived(copy.youngEvents);
const shellViewer = getShellViewer();
const personal = personalCalendar(() =>
  filters.timeBasis === "activity" &&
  $shellViewer.status === "ready" &&
  $shellViewer.viewer
    ? {
        ownerId: $shellViewer.viewer.id,
        locale,
        from: range.start,
        to: range.end,
      }
    : null,
);
const conflicts = $derived(youngCalendarConflicts(data, personal.items));
const conflictStatus = $derived.by(() => {
  if ($shellViewer.status === "loading") return "loading";
  if ($shellViewer.status === "error") return "failed";
  if (!$shellViewer.viewer || personal.needsSignIn) return "signin";
  return personal.status;
});

function retryCheck(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement)
    event.currentTarget
      .closest<HTMLElement>('[role="status"]')
      ?.focus({ preventScroll: true });
  if ($shellViewer.status === "error") void shellViewer.retry();
  else personal.retry();
}

const calendarHref = $derived.by(() => {
  const currentFilters = filters;
  return function calendarHref(
    targetView: "day" | "week" | "month",
    date: string,
  ) {
    const params = new URLSearchParams({ view: targetView, date });
    for (const key of [
      "search",
      "module",
      "activityLevel",
      "category",
      "organizerId",
      "organizationId",
    ] as const) {
      if (currentFilters[key]) params.set(key, currentFilters[key]);
    }
    if (currentFilters.active != null)
      params.set("active", String(currentFilters.active));
    if (currentFilters.timeBasis !== "activity")
      params.set("timeBasis", currentFilters.timeBasis);
    return `/catalog/young-events/calendar?${params.toString()}`;
  };
});

const calendarLabels = $derived({
  agenda: youngCopy.agenda,
  otherModule: youngCopy.otherModule,
  noSessions: youngCopy.noSessions,
  ongoing: youngCopy.ongoing,
  viewLabel: copy.workspace.calendarViewLabel,
  earlierDates: youngCopy.earlierDates,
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
  calendarEmpty: youngCopy.calendarEmpty,
  dayTimes: youngCopy.dayTimes,
  crossDayRanges: youngCopy.crossDayRanges,
  startsAt: youngCopy.startsAt,
  endsAt: youngCopy.endsAt,
});
</script>

<CollectionPage title={youngCopy.calendarTitle}>
  {#snippet belowTitle()}
    {#if filters.timeBasis === "activity"}
      <div
        tabindex="-1"
        role="status"
        class="mt-1 flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere] md:min-h-8"
      >
        {#if conflictStatus === "loading"}
          <span>{youngCopy.conflictLoading}</span>
        {:else if conflictStatus === "signin"}
          <a
            class="inline-flex min-h-11 items-center text-primary-text underline underline-offset-4 md:min-h-8"
            href={`/account/sign-in?callbackUrl=${encodeURIComponent(calendarHref(view, anchorDate))}`}
          >{youngCopy.conflictSignin}</a>
        {:else if conflictStatus === "failed"}
          <span class="text-destructive-text">{youngCopy.conflictUnavailable}</span>
          <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={retryCheck}>
            {youngCopy.workspace.retry}
          </Button>
        {:else}
          <details>
            <summary class="min-h-11 cursor-pointer py-3 md:min-h-8 md:py-1.5">{youngCopy.conflictChecked}</summary>
            <p class="max-w-prose pb-2">{youngCopy.conflictScope}</p>
          </details>
        {/if}
      </div>
    {/if}
  {/snippet}
  <div class="@container/calendar min-w-0">
    <YoungCalendar
      {today}
      {conflicts}
      {range}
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
  </div>
</CollectionPage>
