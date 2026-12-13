<script lang="ts">
import MonthCalendar from "#lib/components/calendar/MonthCalendar.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { calendarTimelineItemsForDay } from "@/features/workspace/lib/calendar-display-timeline";
import { calendarEventsForDay } from "@/features/workspace/lib/calendar-event-groups";
import { selectedCalendarDay } from "@/features/workspace/lib/calendar-navigation";
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import {
  fetchPersonalCalendar,
  type PersonalCalendarItem,
  personalItemsForDay,
} from "@/features/young/lib/personal-calendar-client";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import {
  campusMonthGridKeys,
  formatCampusDate,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import CalendarTabToolbar from "./CalendarTabToolbar.svelte";

let { signedData }: { signedData: SignedWorkspaceData } = $props();
const shellViewer = getShellViewer();
const currentOwner = $derived(
  $shellViewer.viewer?.id === signedData.navStats.user.id,
);
const copy = $derived(signedData.copy);
const locale = $derived(signedData.locale);
const calendar = $derived(signedData.overview?.calendar);
const params = $derived((page.shallow?.url ?? page.url).searchParams);
const today = $derived(
  calendar?.todayDate ??
    toCampusDateKey(signedData.referenceNow ?? new Date()) ??
    "",
);
const selected = $derived(selectedCalendarDay(params, calendar, today));
const month = $derived(selected.slice(0, 7));
const dates = $derived(
  campusMonthGridKeys(month)
    .filter((week) => week.some((day) => day.startsWith(month)))
    .flat(),
);

function selectDay(day: string) {
  return goto(
    workspaceTabHref("calendar", {
      calendarDay: day,
      calendarView: "day",
      calendarSemester: params.get("calendarSemester"),
    }),
    { shallow: true, replace: true, state: page.state },
  );
}

let retry = $state(0);
const request = $derived(
  currentOwner
    ? {
        from: dates[0],
        to: dates[dates.length - 1],
        locale,
        retry,
      }
    : null,
);
let response = $state.raw<{
  request: NonNullable<typeof request>;
  items: PersonalCalendarItem[];
  failed: boolean;
}>();
// Ignore the previous month's response immediately, even before effect cleanup.
const result = $derived(response?.request === request ? response : undefined);

$effect(() => {
  const range = request;
  if (!range) return;
  const controller = new AbortController();
  const { signal } = controller;
  void fetchPersonalCalendar(range.from, range.to, signal).then(
    (items) => {
      if (!signal.aborted) response = { request: range, items, failed: false };
    },
    () => {
      if (!signal.aborted)
        response = { request: range, items: [], failed: true };
    },
  );
  return () => controller.abort();
});

// The server already supplied academic entries for term dates. Only add
// activities there. Outside the term the range endpoint supplies all kinds.
const termDays = $derived(
  new Set(
    hasWorkspaceSubscriptions(signedData)
      ? calendar?.semesterWeeks?.flat()
      : [],
  ),
);
const personal = $derived(result?.items ?? []);
const activities = $derived(
  personal.filter((item) => item.type === "young_event"),
);
const days = $derived(
  dates.map((key) => {
    const inTerm = termDays.has(key);
    return {
      key,
      dateLabel: formatCampusDate(key, key, locale, {
        month: "short",
        day: "numeric",
      }),
      weekdayLabel: formatCampusDate(key, key, locale, { weekday: "long" }),
      isToday: key === today,
      events: [
        ...(inTerm && calendar
          ? calendarTimelineItemsForDay(
              calendarEventsForDay(calendar, key),
              copy,
            )
          : []),
        ...personalItemsForDay(inTerm ? activities : personal, key),
      ].sort((a, b) => a.sort - b.sort),
    };
  }),
);
</script>

{#if currentOwner}
  <section class="grid min-w-0 gap-3 sm:gap-4">
    <CalendarTabToolbar
      {signedData}
      {month}
      semester={params.has("calendarSemester") ? calendar?.activeCalendarSemesterName : null}
      {today}
      {selectDay}
    />
    {#if result?.failed}
      <Alert.Message variant="destructive">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="min-w-0 flex-1">{copy.workspace.calendarLoadFailed}</span>
          <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={() => retry++}>
            {copy.youngEvents.workspace.retry}
          </Button>
        </div>
      </Alert.Message>
    {/if}
    <MonthCalendar
      {days} {month} {today} {locale}
      picked={selected} pick={selectDay}
      status={!result ? "loading" : result.failed ? "failed" : "ready"}
      loadingLabel={copy.youngEvents.workspace.loading}
      emptyLabel={copy.workspace.calendarAgendaEmpty}
      todayLabel={copy.workspace.todayAction}
    />
  </section>
{:else}
  <p role="status">{copy.youngEvents.workspace.loading}</p>
{/if}
