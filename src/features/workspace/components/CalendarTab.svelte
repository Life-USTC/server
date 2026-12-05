<script lang="ts">
import { onDestroy } from "svelte";
import MonthCalendar from "#lib/components/calendar/MonthCalendar.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import {
  addMonths,
  monthWeeks,
} from "@/features/workspace/lib/calendar-date-keys";
import { workspaceCalendarOwner } from "@/features/workspace/lib/workspace-calendar-owner";
import { hasWorkspaceSubscriptions } from "@/features/workspace/lib/workspace-subscription-state";
import {
  fetchPersonalCalendar,
  type PersonalCalendarItem,
  personalItemsForDay,
} from "@/features/young/lib/personal-calendar-client";
import { getWorkspacePageCopy } from "@/lib/shell/page-copy";
import { getShellViewer } from "@/lib/shell/shell-viewer";
import { formatCampusDate, toCampusDateKey } from "@/lib/time/campus-date";
import { browser } from "$app/env";
import CalendarTabToolbar from "./CalendarTabToolbar.svelte";
import type { WorkspaceCalendarTabProps } from "./workspace-calendar-component-types";

export let workspaceCopy: WorkspaceCalendarTabProps["workspaceCopy"];
export let sectionCopy: WorkspaceCalendarTabProps["sectionCopy"];
export let subscriptionsCopy: WorkspaceCalendarTabProps["subscriptionsCopy"];
export let signedData: WorkspaceCalendarTabProps["signedData"];
export let setCalendarDay: WorkspaceCalendarTabProps["setCalendarDay"];
export let explicitSemester = false;
export let calendarView: WorkspaceCalendarTabProps["calendarView"];
export let calendarDay: WorkspaceCalendarTabProps["calendarDay"];
export let calendarMonth: WorkspaceCalendarTabProps["calendarMonth"];
export let calendarWeekStart: WorkspaceCalendarTabProps["calendarWeekStart"];
export let calendarData: WorkspaceCalendarTabProps["calendarData"];
export let calendarEventsForDay: WorkspaceCalendarTabProps["calendarEventsForDay"];
export let calendarTimelineItemsForDay: WorkspaceCalendarTabProps["calendarTimelineItemsForDay"];
$: today =
  calendarData?.todayDate || toCampusDateKey(new Date()) || calendarDay;
$: selected =
  calendarView === "week"
    ? calendarWeekStart
    : calendarView === "month" && !calendarDay.startsWith(calendarMonth)
      ? calendarMonth + "-01"
      : calendarDay || today;
$: month = selected.slice(0, 7);
$: rangeKeys = monthWeeks(month)
  .filter((week) => week.some((day) => day.startsWith(month)))
  .flat();
$: academic = hasWorkspaceSubscriptions(signedData);
const shellViewer = getShellViewer();
let youngItems: PersonalCalendarItem[] = [];
let youngFailed = false;
let youngLoading = true;
let youngOwnerId = "";
let youngController: AbortController | undefined;
let requestedRange = "";
$: calendarOwner = workspaceCalendarOwner($shellViewer, signedData.demo);
$: ownerId = calendarOwner.id;
$: visibleYoungItems = youngOwnerId === ownerId ? youngItems : [];
$: activityCopy = getWorkspacePageCopy(
  signedData.locale === "en-us" ? "en-us" : "zh-cn",
);
$: requestKey =
  signedData.navStats.user.id === ownerId && rangeKeys.length
    ? `${calendarOwner.epoch}:${signedData.locale}:${rangeKeys[0]}:${rangeKeys[rangeKeys.length - 1]}`
    : "";
$: if (browser && requestKey !== requestedRange) {
  requestedRange = requestKey;
  youngController?.abort();
  youngItems = [];
  youngFailed = false;
  youngLoading = Boolean(requestKey);
  if (requestKey)
    void loadYoung(
      ownerId,
      calendarOwner.epoch,
      rangeKeys[0],
      rangeKeys[rangeKeys.length - 1],
    );
}
async function loadYoung(
  requestOwnerId: string,
  requestEpoch: string,
  from: string,
  to: string,
) {
  const controller = new AbortController();
  youngController = controller;
  youngOwnerId = requestOwnerId;
  try {
    const items = await fetchPersonalCalendar(from, to, controller.signal);
    if (
      !controller.signal.aborted &&
      signedData.navStats.user.id === requestOwnerId &&
      calendarOwner.epoch === requestEpoch
    )
      youngItems = items;
  } catch {
    if (
      !controller.signal.aborted &&
      signedData.navStats.user.id === requestOwnerId &&
      calendarOwner.epoch === requestEpoch
    )
      youngFailed = true;
  } finally {
    if (
      !controller.signal.aborted &&
      signedData.navStats.user.id === requestOwnerId &&
      calendarOwner.epoch === requestEpoch
    )
      youngLoading = false;
  }
}
onDestroy(() => youngController?.abort());

$: termDays = new Set(academic ? calendarData?.semesterWeeks.flat() : []);
$: activities = visibleYoungItems.filter((item) => item.type === "young_event");
$: days = rangeKeys.map((key) => ({
  key,
  dateLabel: formatCampusDate(key, key, signedData.locale, {
    month: "short",
    day: "numeric",
  }),
  weekdayLabel: formatCampusDate(key, key, signedData.locale, {
    weekday: "long",
  }),
  isToday: key === today,
  events: [
    ...(termDays.has(key) && calendarData
      ? calendarTimelineItemsForDay(calendarEventsForDay(calendarData, key))
      : []),
    ...personalItemsForDay(
      termDays.has(key) ? activities : visibleYoungItems,
      key,
    ),
  ].sort((a, b) => a.sort - b.sort),
}));
</script>

<section class="grid gap-4">
  {#if signedData.navStats.user.id !== ownerId}
    <p role="status">{activityCopy.youngEvents.workspace.loading}</p>
  {:else}
    <CalendarTabToolbar {workspaceCopy} {sectionCopy} {subscriptionsCopy} {signedData}
      monthLabel={(explicitSemester && calendarData?.activeCalendarSemesterName ? calendarData.activeCalendarSemesterName + " · " : "") + formatCampusDate(month + "-01", month, signedData.locale, { year: "numeric", month: "long" })}
      activitiesManageLabel={activityCopy.youngEvents.workspace.manage}
      previous={() => setCalendarDay(addMonths(month, -1) + "-01")}
      next={() => setCalendarDay(addMonths(month, 1) + "-01")}
      reset={() => setCalendarDay(today)} />
    {#if youngFailed}<p role="alert">{activityCopy.youngEvents.workspace.failed}</p><Button variant="outline" onclick={() => requestedRange = ""}>{activityCopy.youngEvents.workspace.retry}</Button>{/if}
    <MonthCalendar {days} {month} picked={selected} pick={setCalendarDay} locale={signedData.locale}
      emptyLabel={youngLoading ? "" : workspaceCopy.calendarAgendaEmpty} todayLabel={workspaceCopy.todayAction} />
  {/if}
</section>
