<script lang="ts">
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import DayTimeline from "#lib/components/calendar/DayTimeline.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Tabs from "#lib/components/ui/tabs/index.js";
import { homeSchedule } from "@/features/workspace/lib/home-schedule";
import type { personalCalendar } from "@/features/workspace/lib/personal-calendar.svelte";
import type {
  HomeLayoutLabels,
  HomeViewerData,
} from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import { formatCampusDate } from "@/lib/time/campus-date";
import HomeSection from "./HomeSection.svelte";
import OverviewTermSelectionCard from "./OverviewTermSelectionCard.svelte";
import OverviewWeek from "./OverviewWeek.svelte";

let {
  signedData,
  labels,
  calendar,
  view = $bindable(),
}: {
  signedData: HomeViewerData;
  labels: HomeLayoutLabels;
  calendar: ReturnType<typeof personalCalendar>;
  view: string;
} = $props();

const copy = $derived(signedData.copy);
const scheduleTabClass =
  "min-h-11 text-balance whitespace-normal text-sm md:min-h-8 @max-[12rem]/calendar:px-0.5";
const locale = $derived(signedData.locale);
const preview = $derived(signedData.overview?.calendar);
const schedule = $derived(
  preview && homeSchedule(signedData, preview, calendar.activities),
);
const loading = $derived(calendar.status === "loading");
</script>

{#if schedule}
  {@const today = schedule.todayKey}
  {@const focus = schedule.focus}
  <section aria-label={labels.schedule} data-overview-sections aria-busy={loading} class="grid min-w-0 gap-4">
    <HomeSection
      title={formatCampusDate(today, today, locale, { weekday: "long", month: "short", day: "numeric" })}
      icon={CalendarClockIcon}
      href={workspaceTabHref("calendar", { calendarView: "day", calendarDay: today })}
      linkLabel={labels.calendar}
    >
      <Tabs.Root bind:value={view} class="@container/calendar min-w-0">
        <Tabs.List class="grid h-auto! w-full grid-cols-2" aria-label={labels.schedule}>
          <Tabs.Trigger value="today" class={scheduleTabClass}>{copy.workspace.todayAction}</Tabs.Trigger>
          <Tabs.Trigger value="week" class={scheduleTabClass}>{labels.week}</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="today" class="min-w-0 empty:hidden">
          <DayTimeline
            items={schedule.days[0].events}
            {locale}
            emptyLabel={calendar.status === "ready" ? labels.empty : ""}
          >
            {#snippet annotation(item)}
              {#if schedule.overdue.has(item.key)}
                <Badge class="ms-1 align-middle" variant="status-overdue">{copy.homeworks.overdueLabel}</Badge>
              {:else if focus?.key === item.key}
                <Badge class="ms-1 align-middle" variant="secondary">{copy.workspace.focus[focus.status]}</Badge>
              {/if}
            {/snippet}
          </DayTimeline>
        </Tabs.Content>
        <Tabs.Content value="week" class="min-w-0 empty:hidden">
          {#if view === "week"}
            <OverviewWeek {labels} {schedule} {signedData} ready={calendar.status === "ready"} />
          {/if}
        </Tabs.Content>
      </Tabs.Root>
      {#if loading}
        <p class="record-meta" role="status">{copy.youngEvents.workspace.loading}</p>
      {:else if calendar.status === "failed"}
        <Alert.Message variant="destructive">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="min-w-0 flex-1">{copy.workspace.calendarLoadFailed}</span>
            <Button variant="outline" class="min-h-11 text-foreground md:min-h-8" onclick={calendar.retry}>
              {copy.youngEvents.workspace.retry}
            </Button>
          </div>
        </Alert.Message>
      {/if}
    </HomeSection>
    {#if !signedData.overview?.hasCurrentTermSelection}
      <OverviewTermSelectionCard {signedData} />
    {/if}
  </section>
{/if}
