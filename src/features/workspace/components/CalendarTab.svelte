<script lang="ts">
import MonthCalendar from "#lib/components/calendar/MonthCalendar.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { personalCalendar } from "@/features/calendar/lib/personal-calendar.svelte";
import { calendarTimelineItemsForDay } from "@/features/workspace/lib/calendar-display-timeline";
import { calendarEventsForDay } from "@/features/workspace/lib/calendar-event-groups";
import { selectedCalendarDay } from "@/features/workspace/lib/calendar-navigation";
import { watchesOnDay } from "@/features/workspace/lib/campus-calendar";
import { personalTimelineByDay } from "@/features/workspace/lib/personal-calendar-timeline";
import type { SignedWorkspaceData } from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import { savedSectionsPath } from "@/lib/navigation/directory";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import {
  campusMonthGridKeys,
  formatCampusDate,
  toCampusDateKey,
} from "@/lib/time/campus-date";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import CalendarTabToolbar from "./CalendarTabToolbar.svelte";

let { signedData }: { signedData: SignedWorkspaceData<"calendar"> } = $props();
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

const personal = personalCalendar(() =>
  currentOwner
    ? {
        ownerId: signedData.navStats.user.id,
        locale,
        from: dates[0],
        to: dates[dates.length - 1],
      }
    : null,
);

const termDays = $derived(
  new Set(
    hasWorkspaceSubscriptions(signedData)
      ? calendar?.semesterWeeks?.flat()
      : [],
  ),
);
const personalDays = $derived(
  personalTimelineByDay(personal.items, dates[0], dates[dates.length - 1], {
    termDays,
    badges: copy.subscriptions.kindBadge,
    labels: copy.CalendarEventCard,
    courseNamesBySection: calendar?.courseNamesBySection,
  }),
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
        ...(personalDays.get(key) ?? []),
        ...watchesOnDay(signedData.calendarWatches ?? [], key, copy.campus),
      ].sort((a, b) => a.sort - b.sort),
    };
  }),
);
</script>

{#if currentOwner}
  <section class="@container/calendar grid min-w-0 gap-3 sm:gap-4">
    <CalendarTabToolbar
      {signedData}
      {month}
      semester={params.has("calendarSemester") ? calendar?.activeCalendarSemesterName : null}
      {today}
      {selectDay}
    />
    {#if signedData.subscribedSectionCount === 0 && personal.status === "ready"}
      <div class="grid gap-1 text-sm">
        <p class="text-muted-foreground">{copy.setup.help}</p>
        <div class="flex flex-wrap gap-3">
          <a class="py-2 font-medium text-primary-text hover:underline" href={savedSectionsPath+"#bulk-calendar"}>{copy.setup.bulk}</a>
          <a class="py-2 text-primary-text hover:underline" href="/catalog/sections">{copy.setup.sections}</a>
        </div>
      </div>
    {/if}
    {#if personal.status === "failed"}
      <Alert.Message variant="destructive">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="min-w-0 flex-1">{copy.workspace.calendarLoadFailed}</span>
          <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={personal.retry}>
            {copy.youngEvents.workspace.retry}
          </Button>
        </div>
      </Alert.Message>
    {/if}
    <MonthCalendar
      weekLabels={copy.sectionDetail.timelineWeekLabels}
      {days} {month} {today} {locale}
      picked={selected} pick={selectDay}
      status={personal.status}
      loadingLabel={copy.youngEvents.workspace.loading}
      emptyLabel={copy.workspace.calendarAgendaEmpty}
      todayLabel={copy.workspace.todayAction}
    />
  </section>
{:else}
  <p role="status">{copy.youngEvents.workspace.loading}</p>
{/if}
