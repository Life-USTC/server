<script lang="ts">
import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import MapPinIcon from "@lucide/svelte/icons/map-pin";
import RouteIcon from "@lucide/svelte/icons/route";
import StarIcon from "@lucide/svelte/icons/star";
import { onMount, tick } from "svelte";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import EmptyState from "#lib/components/EmptyState.svelte";
import TableColumnHeader from "#lib/components/TableColumnHeader.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import * as Tabs from "#lib/components/ui/tabs/index.js";
import {
  buildApplicableBusRoutes,
  getDefaultBusSelection,
  resolveClientBusDayType,
} from "@/features/bus/lib/bus-client";
import { busJourney } from "@/features/bus/lib/bus-client-selection";
import {
  busViewHref,
  readBusJourney,
} from "@/features/bus/lib/bus-journey-url";
import {
  busStopFilterFields,
  filterBusTableRoutes,
} from "@/features/bus/lib/bus-table-filters";
import type { BusUserPreferenceSummary } from "@/features/bus/lib/bus-types";
import {
  busServiceLabel,
  hasEstimatedBusTimes,
  nextBusTripHighlightKey,
} from "@/features/workspace/lib/bus";
import { createBusPreferenceSave } from "@/features/workspace/lib/bus-preferences.svelte";
import type {
  BusSelection,
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import { parseCampusDateKey } from "@/lib/time/campus-date";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import BusCampusPicker from "./BusCampusPicker.svelte";
import BusServiceSources from "./BusServiceSources.svelte";
import BusTabNextDepartures from "./BusTabNextDepartures.svelte";
import BusTabSettings from "./BusTabSettings.svelte";
import BusTabTimetable from "./BusTabTimetable.svelte";
import BusTabTimetableNotice from "./BusTabTimetableNotice.svelte";

const RECENT_BUS_ROUTE_KEY = "life-ustc:recent-bus-route:v1";
const formId = "bus-table-filters";
const scrollClearance =
  "scroll-mb-[calc(4.25rem+env(safe-area-inset-bottom))] max-[20rem]:scroll-mb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:scroll-mb-3";

let {
  bus,
  busCopy,
  savedPreference,
  viewer,
}: {
  bus: WorkspaceBusData | null;
  busCopy: WorkspaceBusCopy;
  savedPreference: BusUserPreferenceSummary | null | undefined;
  viewer: string | null | undefined;
} = $props();

let loadAttempt = $state(0);
const fallback = latestRead(
  () => (bus ? null : { loadAttempt }),
  async (_, signal) => {
    const response = await fetch(
      `/api/catalog/bus/calendar?serviceDate=${shanghaiDayjs().format("YYYY-MM-DD")}`,
      {
        credentials: "same-origin",
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      },
    );
    if (!response.ok) throw new Error("Could not load the timetable");
    return (await response.json()) as WorkspaceBusData;
  },
);
const baseBus = $derived(bus ?? fallback.value);
let now = $state.raw<Date>();
let recent = $state.raw<BusUserPreferenceSummary>();
let storageFailed = $state(false);
const busPlannerReady = $derived(Boolean(now));

function recentRoute(): BusUserPreferenceSummary | undefined {
  try {
    const stored = JSON.parse(
      getLocalStorageItem(RECENT_BUS_ROUTE_KEY) ?? "null",
    );
    if (
      Number.isInteger(stored?.startCampusId) &&
      Number.isInteger(stored?.endCampusId)
    ) {
      return {
        preferredOriginCampusId: stored.startCampusId,
        preferredDestinationCampusId: stored.endCampusId,
        showDepartedTrips: false,
      };
    }
  } catch {
    removeLocalStorageItem(RECENT_BUS_ROUTE_KEY);
  }
}

onMount(() => {
  now = new Date();

  const timer = window.setInterval(() => {
    now = new Date();
  }, 60_000);
  return () => window.clearInterval(timer);
});

$effect(() => {
  if (viewer === null) recent = recentRoute();
});

let view = $derived(
  page.url.searchParams.get("view") === "timetable" ? "timetable" : "upcoming",
);
const timetableOpen = $derived(view === "timetable");
let plannerControlsOpen = $state(false);
let tableDraft = $state.raw<Record<string, string>>({});
let tableFilters = $state.raw<Record<string, string>>({});
let applied = $state.raw<BusSelection>();
let draft = $state.raw<BusSelection>();
const referenceTime = $derived(now ?? new Date(baseBus?.fetchedAt ?? 0));
const today = $derived(shanghaiDayjs(referenceTime).format("YYYY-MM-DD"));
let pickedDate = $derived.by(() => {
  const date = page.url.searchParams.get("date");
  return date && parseCampusDateKey(date) ? date : undefined;
});
const serviceDate = $derived(timetableOpen ? (pickedDate ?? today) : today);
const currentSchedule = $derived(serviceDate === today);
const dayType = $derived(
  resolveClientBusDayType(shanghaiDayjs(serviceDate).toDate()),
);
// Date changes can replace a single line or add a special trip without a
// version change. Never display the previous date while the read is in flight.
let versionAttempt = $state(0);
async function readCalendar(
  { serviceDate }: { serviceDate: string },
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ serviceDate });
  const response = await fetch(`/api/catalog/bus/calendar?${query}`, {
    credentials: "omit",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) throw new Error("Could not load the dated timetable");
  return (await response.json()) as WorkspaceBusData;
}

// A preview can stay open over midnight. Keep the live map and new defaults
// anchored to today's operating routes even while viewing a different date.
const initialDate = $derived(baseBus?.service?.date);
const live = latestRead(
  () =>
    baseBus && initialDate !== today
      ? { serviceDate: today, versionAttempt }
      : null,
  readCalendar,
);
const todayBus = $derived(initialDate === today ? baseBus : live.value);
const dated = latestRead(
  () =>
    baseBus && !currentSchedule && initialDate !== serviceDate
      ? { serviceDate, versionAttempt }
      : null,
  readCalendar,
);
const schedule = $derived(
  currentSchedule
    ? todayBus
    : initialDate === serviceDate
      ? baseBus
      : dated.value,
);
const unavailable = $derived(schedule?.service?.status === "unpublished");
const scheduleLabel = $derived(
  schedule ? busServiceLabel(busCopy, schedule.service, dayType) : "",
);
const timetableTitle = $derived(
  scheduleLabel ? `${serviceDate} · ${scheduleLabel}` : serviceDate,
);
const loadedBus = $derived(schedule ?? baseBus);
function selectDate(date: string) {
  plannerControlsOpen = false;
  if (date !== serviceDate) {
    // Route identifiers and stops can change between two dates in one release.
    tableDraft = {};
    tableFilters = {};
  }
  pickedDate = date === today ? undefined : date;
}
function shiftDate(days: number) {
  selectDate(shanghaiDayjs(serviceDate).add(days, "day").format("YYYY-MM-DD"));
}

const params = $derived(readBusJourney(page.url.searchParams));
const linked = $derived(
  baseBus && params
    ? busJourney(baseBus, params.from, params.to, "release")
    : null,
);
const selection = $derived.by((): BusSelection => {
  if (applied) return applied;
  const preference = savedPreference ?? recent;
  return {
    ...(linked ??
      (baseBus
        ? getDefaultBusSelection(baseBus, preference ?? null)
        : { startCampusId: null, endCampusId: null })),
    showDepartedTrips: preference?.showDepartedTrips ?? false,
  };
});
const plannerDraft = $derived(draft ?? selection);
const originCampusId = $derived(selection.startCampusId);
const destinationCampusId = $derived(selection.endCampusId);
const knownJourney = $derived(
  Boolean(
    baseBus &&
      busJourney(baseBus, originCampusId, destinationCampusId, "release"),
  ),
);
const canUseCurrentJourney = $derived.by(() => {
  if (!todayBus) return false;
  const active = new Set(todayBus.trips.map((trip) => trip.routeId));
  return Boolean(
    busJourney(
      {
        campuses: todayBus.campuses,
        routes: todayBus.routes.filter((route) => active.has(route.id)),
      },
      originCampusId,
      destinationCampusId,
    ),
  );
});
const routes = $derived(
  schedule
    ? buildApplicableBusRoutes({
        data: schedule,
        dayType,
        originCampusId,
        destinationCampusId,
        showDepartedTrips: selection.showDepartedTrips,
        now: currentSchedule ? referenceTime : null,
      })
    : [],
);
const appliedRouteIds = $derived(routes.map((r) => r.route.id));
const suspended = $derived(
  schedule?.service?.status === "suspended" ||
    (appliedRouteIds.length > 0 &&
      appliedRouteIds.every((id) =>
        schedule?.service?.tables.some(
          (table) => table.pattern === "off" && table.routeIds.includes(id),
        ),
      )),
);
const busApplicableRoutes = $derived(
  filterBusTableRoutes(
    routes,
    tableFilters,
    currentSchedule ? "upcomingTrips" : "allTrips",
  ),
);
const busNextTripHighlightKey = $derived(
  nextBusTripHighlightKey(busApplicableRoutes),
);
const busShowsEstimatedHint = $derived(
  hasEstimatedBusTimes(busApplicableRoutes),
);
const routeOptions = $derived(
  loadedBus?.routes.map((route) => ({
    value: String(route.id),
    label: route.descriptionPrimary,
  })) ?? [],
);
const stopFields = $derived(
  loadedBus?.campuses.flatMap((campus) =>
    busStopFilterFields(campus.id, campus.namePrimary, busCopy),
  ) ?? [],
);

const preferences = createBusPreferenceSave(
  () => (savedPreference && viewer ? viewer : undefined),
  () => busCopy.preferences.saved,
);

const preferred = $derived(preferences.saved ?? savedPreference ?? recent);
const usual = $derived(
  loadedBus &&
    busJourney(
      loadedBus,
      preferred?.preferredOriginCampusId,
      preferred?.preferredDestinationCampusId,
    ),
);
const canReverse = $derived(
  Boolean(
    schedule && busJourney(schedule, destinationCampusId, originCampusId),
  ),
);
const canSave = $derived(viewer === null || Boolean(viewer && savedPreference));

function beginEdit() {
  // A delayed preferences read must not replace a journey the user has started editing.
  applied ??= selection;
}

function updateFilters(patch: Record<string, string>) {
  beginEdit();
  tableDraft = { ...tableDraft, ...patch };
}

function updatePlanner(next: BusSelection) {
  beginEdit();
  draft = next;
}

let applyButton = $state<HTMLButtonElement | null>(null);
let defaultButton = $state<HTMLButtonElement | null>(null);
function retrySave() {
  (applyButton ?? defaultButton)?.focus({ preventScroll: true });
  void preferences.retry();
}

function showSaveError(element: HTMLElement) {
  const active = document.activeElement;
  if (active !== applyButton && active !== defaultButton) return;
  element.focus({ preventScroll: true });
  // The separate departure request can finish after the save fails and
  // push Retry below the navigation. Respect focus moving elsewhere.
  const observer = new ResizeObserver(() => {
    if (element.matches(":focus-within"))
      element.scrollIntoView({ block: "nearest" });
  });
  observer.observe(element);

  return () => observer.disconnect();
}

function revealPlannerControl(event: FocusEvent) {
  const control = event.target;
  if (!(control instanceof HTMLElement) || !control.matches(":focus-visible"))
    return;

  revealControl(control);
}

function revealControl(control: HTMLElement) {
  const nav = document.querySelector("[data-mobile-primary-navigation]");
  const header = document.querySelector("[data-shell-topbar]");
  // Closing the picker can briefly shift the sticky header offscreen.
  const top = (header?.getBoundingClientRect().height ?? 0) + 4;
  const bottom = (nav?.getBoundingClientRect().top || window.innerHeight) - 4;
  const bounds = control.getBoundingClientRect();
  if (bounds.top < top || bounds.bottom > bottom) {
    window.scrollBy(0, (bounds.top + bounds.bottom - top - bottom) / 2);
  }
}

function revealPlanner(panel: HTMLElement) {
  const form = panel.closest("form");
  form?.scrollIntoView({ block: "nearest" });
  return () => {
    // On a short screen, Escape may return focus above the viewport.
    void tick().then(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && form?.contains(active))
        revealControl(active);
    });
  };
}

function setJourneyUrl(from: number | null, to: number | null) {
  const url = new URL(location.href);
  if (
    baseBus &&
    from !== null &&
    to !== null &&
    busJourney(baseBus, from, to, "release")
  ) {
    url.searchParams.set("from", String(from));
    url.searchParams.set("to", String(to));
  } else {
    url.searchParams.delete("from");
    url.searchParams.delete("to");
  }
  if (timetableOpen) url.searchParams.set("view", "timetable");
  else url.searchParams.delete("view");
  replaceState(url, page.state);
}

// Looking up a different direction must not save a preference or submit draft filters.
function previewJourney(startCampusId: number, endCampusId: number) {
  applied = { ...selection, startCampusId, endCampusId };
  // Filters for the previous direction could hide the return trip.
  draft = undefined;
  tableDraft = {};
  tableFilters = {};
  plannerControlsOpen = false;
  setJourneyUrl(startCampusId, endCampusId);
}

function applyFilters(event: SubmitEvent) {
  event.preventDefault();
  if (!busPlannerReady) return;
  const next = plannerDraft;
  const departedChanged =
    next.showDepartedTrips !== selection.showDepartedTrips;
  applied = next;
  draft = undefined;
  tableFilters = tableDraft;
  plannerControlsOpen = false;
  if (departedChanged && savedPreference) {
    preferences.save({
      ...(preferences.pending ?? preferences.saved ?? savedPreference),
      showDepartedTrips: next.showDepartedTrips,
    });
  }
}

function saveJourney() {
  if (!canUseCurrentJourney) return;
  const { startCampusId, endCampusId, showDepartedTrips } = selection;
  if (savedPreference) {
    preferences.save({
      preferredOriginCampusId: startCampusId,
      preferredDestinationCampusId: endCampusId,
      showDepartedTrips,
    });
  } else if (viewer === null && startCampusId != null && endCampusId != null) {
    const value = JSON.stringify({ startCampusId, endCampusId });
    setLocalStorageItem(RECENT_BUS_ROUTE_KEY, value);
    storageFailed = getLocalStorageItem(RECENT_BUS_ROUTE_KEY) !== value;
    if (storageFailed) return;
    recent = {
      preferredOriginCampusId: startCampusId,
      preferredDestinationCampusId: endCampusId,
      showDepartedTrips: false,
    };
  }
}

function clearFilters() {
  beginEdit();
  plannerControlsOpen = false;
  tableDraft = {};
  draft = undefined;
}
</script>

<div class="grid min-w-0 gap-3">
  {#if loadedBus}
    {#if originCampusId === null || destinationCampusId === null}
      <EmptyState title={busCopy.empty} />
    {:else}
      {#key viewer}
        <BusCampusPicker bus={loadedBus} fallbackCampuses={baseBus?.campuses} copy={busCopy} origin={originCampusId} destination={destinationCampusId} {viewer} choose={previewJourney} {canReverse} {usual} />
      {/key}
      <Tabs.Root bind:value={view} class="min-w-0 gap-4">
        <div class="flex flex-wrap items-center justify-between gap-x-1 gap-y-1">
          <Tabs.List aria-label={busCopy.workspaceTitle} class="max-w-full group-data-horizontal/tabs:h-auto">
            <Tabs.Trigger value="upcoming" class="min-h-11 flex-auto whitespace-normal px-1.5 max-[19rem]:px-0.5 sm:px-4">{busCopy.upcomingView}</Tabs.Trigger>
            <Tabs.Trigger value="timetable" class="min-h-11 flex-auto whitespace-normal px-1.5 max-[19rem]:px-0.5 sm:px-4">{busCopy.fullTimetable}</Tabs.Trigger>
          </Tabs.List>
          <div class="ml-auto flex flex-wrap items-center sm:gap-x-1">
            {#if canSave}
              {@const isDefault = usual && usual.startCampusId === originCampusId && usual.endCampusId === destinationCampusId}
              {#if routes.length && canUseCurrentJourney}
                {@const starLabel = isDefault ? busCopy.defaultJourney : busCopy.saveJourney}
                <Button class="size-11" size="icon" variant="ghost" bind:ref={defaultButton}
                  disabled={Boolean(isDefault)} aria-label={starLabel} title={starLabel} onclick={saveJourney}>
                  <StarIcon class={isDefault ? "fill-current text-primary-text" : ""} />
                </Button>
              {/if}
            {/if}
            {#if knownJourney}
              <Button icon={MapPinIcon} href={`/campus/map?tab=bus&panel=schedule&from=${originCampusId}&to=${destinationCampusId}&date=${serviceDate}`} variant="ghost" class="min-h-11 px-1 md:px-2">
                {busCopy.boardingMap}
              </Button>
            {/if}
            <Button icon={RouteIcon} href={busViewHref(canUseCurrentJourney ? { from: originCampusId, to: destinationCampusId } : null, timetableOpen, true)} class="min-h-11 min-w-11 px-1 md:min-h-11 md:px-2" variant="ghost" title={busCopy.transitMap}>
              <span>{busCopy.transitMap}</span>
            </Button>
          </div>
        </div>
        {#if storageFailed}<p role="status" class="text-sm text-destructive-text">{busCopy.storageFailed}</p>{/if}
        {#if preferences.status === "saving"}
          <span class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner class="size-4" />{busCopy.preferences.saving}
          </span>
        {/if}
        {#if preferences.status === "failed" || preferences.status === "session-changed"}
          <Alert.Root variant="destructive" tabindex={-1} class="flex flex-wrap items-center gap-x-4 gap-y-2 {scrollClearance}" {@attach showSaveError}>
            {#if preferences.status === "session-changed"}
              <Alert.Description>{busCopy.preferences.sessionChanged}</Alert.Description>
              <Button class="min-h-11" variant="outline" onclick={() => window.location.reload()}>{busCopy.retry}</Button>
            {:else}
              <Alert.Description>{busCopy.preferences.saveFailed}</Alert.Description>
              <Button class="min-h-11" variant="outline" onclick={retrySave}>{busCopy.preferences.retry}</Button>
            {/if}
          </Alert.Root>
        {/if}
        <Tabs.Content value="upcoming" class="min-w-0">
          <BusTabNextDepartures {busCopy} {originCampusId} {destinationCampusId} hasRoutes={knownJourney || routes.length > 0} {suspended} />
        </Tabs.Content>
        <Tabs.Content value="timetable" class="min-w-0">
          <div class="grid min-w-0 gap-3">
            <form class="@container/planner grid min-w-0 scroll-mt-16 gap-2 {scrollClearance}" id={formId} onsubmit={applyFilters} data-slot="collection-header">
              <Popover.Root
                bind:open={plannerControlsOpen}
                onOpenChange={(_, { reason, event, cancel }) => {
                  // Keep the toolbar still until the Apply or Clear click has landed.
                  if (reason !== "outside-press" && reason !== "focus-out") return;
                  const target = event?.target;
                  if (target instanceof Element && target.closest("[data-planner-actions]")) cancel();
                }}
              >
                <div class="flex min-w-0 flex-wrap items-center gap-1 @min-[20rem]/planner:flex-nowrap">
                  <div class="flex min-w-0 max-w-full items-center">
                    <Button variant="ghost" size="icon" class="size-11" icon={ChevronLeftIcon} aria-label={busCopy.previousDay} onclick={() => shiftDate(-1)} />
                    <Popover.Trigger>
                      {#snippet render({ props })}
                        <Button {...props} variant="outline" icon={CalendarDaysIcon} title={busCopy.travelDate}
                          class="min-h-11 min-w-0 shrink whitespace-normal px-2 text-sm tabular-nums max-md:text-sm md:min-h-11 @max-[24rem]/planner:[&_svg]:hidden @max-[16rem]/planner:px-0.5">
                          <span class="min-w-0 wrap-anywhere text-balance">{timetableTitle}</span>
                        </Button>
                      {/snippet}
                    </Popover.Trigger>
                    <Button variant="ghost" size="icon" class="size-11" icon={ChevronRightIcon} aria-label={busCopy.nextDay} onclick={() => shiftDate(1)} />
                  </div>
                  {#if !currentSchedule}
                    <Button class="min-h-11 px-2 text-sm max-md:text-sm md:min-h-11" variant="ghost" onclick={() => selectDate(today)}>{busCopy.todayAction}</Button>
                  {/if}
                </div>
                <Popover.Content inline role="dialog" aria-label={timetableTitle} class="z-auto w-full max-w-[22rem] min-w-0 bg-background p-2 shadow-none">
                  <div class="@container/journey" onfocusin={revealPlannerControl} {@attach revealPlanner}>
                    <BusTabSettings
                      {busCopy}
                      {busPlannerReady}
                      date={serviceDate} {today} onDate={selectDate}
                      selection={plannerDraft}
                      onchange={updatePlanner}
                    />
                  </div>
                </Popover.Content>
                {#if schedule && !unavailable && !suspended}
                  <div class="compact-toolbar top-[calc(3.75rem+1px)] z-10 flex @min-[15rem]/planner:[@media(min-height:28rem)]:sticky min-w-0 flex-wrap items-center gap-x-3 gap-y-1 bg-background sm:gap-x-6">
                    <div class="flex min-w-0 flex-wrap items-center gap-x-4 @max-[18rem]/planner:[&_svg]:hidden">
                      <TableFieldFilter
                        label={busCopy.planner.routes}
                        fields={[{ name: "routeId", label: busCopy.planner.routes, options: routeOptions }]}
                        values={tableDraft}
                        onchange={updateFilters}
                        labels={busCopy.tableFilters}
                        idPrefix="bus-routes"
                        {formId}
                      />
                      <TableColumnHeader
                        label={busCopy.route.stops}
                        active={Object.entries(tableDraft).some(([key, value]) => /^(stop|time)\d+$/.test(key) && Boolean(value))}
                      >
                        <TableFilterFields
                          fields={stopFields}
                          values={tableDraft}
                          onchange={updateFilters}
                          labels={busCopy.tableFilters}
                          idPrefix="bus-stops"
                          {formId}
                        />
                      </TableColumnHeader>
                    </div>
                    <div data-planner-actions class="flex flex-wrap items-center gap-2 max-[35rem]:w-full">
                      <Button class="min-h-11 whitespace-normal md:min-h-11 max-[35rem]:flex-1 @max-[15rem]/planner:px-1" bind:ref={applyButton} type="submit" disabled={!busPlannerReady}>{busCopy.applyFilters}</Button>
                      <Button class="min-h-11 md:min-h-11 @max-[15rem]/planner:px-2" variant="outline" onclick={clearFilters}>{busCopy.clear}</Button>
                    </div>
                  </div>
                {/if}
              </Popover.Root>
            </form>
            {#if unavailable}
              <EmptyState title={busCopy.noTimetable} description={busCopy.service.unpublished} />
            {:else if suspended}
              <EmptyState title={busCopy.service.suspended} />
            {:else if schedule === undefined}
              <Skeleton class="h-32 w-full" />
            {:else if !schedule}
              <EmptyState title={busCopy.loadFailed}>
                <Button variant="outline" onclick={() => versionAttempt++}>{busCopy.retry}</Button>
              </EmptyState>
            {:else if !routes.length && knownJourney}
              <EmptyState title={busCopy.planner.emptySchedule} />
            {:else}
              <BusTabTimetable
                {busApplicableRoutes}
                hasUnfilteredRoutes={routes.length > 0}
                {busCopy}
                {busNextTripHighlightKey}
                filterValues={tableDraft}
                onFilterChange={updateFilters}
                {formId}
              />
            {/if}
            {#if schedule?.service}
              <BusServiceSources service={schedule.service} routeIds={appliedRouteIds} copy={busCopy} />
            {/if}
          </div>
        </Tabs.Content>
      </Tabs.Root>
    {/if}
    {#if schedule}
      <BusTabTimetableNotice bus={schedule} {busCopy} busShowsEstimatedHint={timetableOpen && busShowsEstimatedHint} />
    {/if}
  {:else if loadedBus === null}
    <EmptyState title={busCopy.loadFailed}>
      <Button variant="outline" onclick={() => loadAttempt++}>{busCopy.retry}</Button>
    </EmptyState>
  {:else}
    <div class="grid gap-3" aria-label={busCopy.workspaceTitle} aria-busy="true">
      <Skeleton class="h-12 w-full" />
      <Skeleton class="h-48 w-full" />
    </div>
  {/if}
</div>
