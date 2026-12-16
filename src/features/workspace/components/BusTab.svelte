<script lang="ts">
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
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
import {
  buildApplicableBusRoutes,
  getDefaultBusSelection,
  resolveClientBusDayType,
} from "@/features/bus/lib/bus-client";
import { busJourney } from "@/features/bus/lib/bus-client-selection";
import { readBusJourney } from "@/features/bus/lib/bus-journey-url";
import {
  busStopFilterFields,
  filterBusTableRoutes,
} from "@/features/bus/lib/bus-table-filters";
import type { BusUserPreferenceSummary } from "@/features/bus/lib/bus-types";
import {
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
import { formatMessage } from "@/shared/lib/format-message";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import BusCampusPicker from "./BusCampusPicker.svelte";
import BusTabNextDepartures from "./BusTabNextDepartures.svelte";
import BusTabSettings from "./BusTabSettings.svelte";
import BusTabTimetable from "./BusTabTimetable.svelte";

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
    const response = await fetch("/api/catalog/bus", {
      credentials: "same-origin",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok) throw new Error("Could not load the timetable");
    return (await response.json()) as WorkspaceBusData;
  },
);
const loadedBus = $derived(bus ?? fallback.value);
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

let timetableOpen = $state(true);
let plannerControlsOpen = $state(false);
let tableDraft = $state.raw<Record<string, string>>({});
let tableFilters = $state.raw<Record<string, string>>({});
let applied = $state.raw<BusSelection>();
let draft = $state.raw<BusSelection>();
const referenceTime = $derived(now ?? new Date(loadedBus?.fetchedAt ?? 0));
const today = $derived(resolveClientBusDayType(referenceTime));
const params = $derived(readBusJourney(page.url.searchParams));
const linked = $derived(
  loadedBus && params ? busJourney(loadedBus, params.from, params.to) : null,
);
const selection = $derived.by((): BusSelection => {
  if (applied) return applied;
  const preference = savedPreference ?? recent;
  return {
    ...(linked ??
      (loadedBus
        ? getDefaultBusSelection(loadedBus, preference ?? null)
        : { startCampusId: null, endCampusId: null })),
    dayType: today,
    showDepartedTrips: preference?.showDepartedTrips ?? false,
  };
});
const plannerDraft = $derived(draft ?? selection);
const originCampusId = $derived(selection.startCampusId);
const destinationCampusId = $derived(selection.endCampusId);
const currentSchedule = $derived(selection.dayType === today);
const timetableTitle = $derived(
  formatMessage(busCopy.dayTimetable, {
    day: busCopy.dayType[selection.dayType],
  }),
);
const routes = $derived(
  loadedBus
    ? buildApplicableBusRoutes({
        data: loadedBus,
        dayType: selection.dayType,
        originCampusId,
        destinationCampusId,
        showDepartedTrips: selection.showDepartedTrips,
        now: currentSchedule ? referenceTime : null,
      })
    : [],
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
    loadedBus && busJourney(loadedBus, destinationCampusId, originCampusId),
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

function reverseBusStops() {
  updatePlanner({
    ...plannerDraft,
    startCampusId: plannerDraft.endCampusId,
    endCampusId: plannerDraft.startCampusId,
  });
  plannerControlsOpen = true;
}

let applyButton = $state<HTMLButtonElement | null>(null);
let defaultButton = $state<HTMLButtonElement | null>(null);
let departureSummary = $state<HTMLElement>();

function retrySave() {
  applyButton?.focus({ preventScroll: true });
  void preferences.retry();
}

function showSaveError(element: HTMLElement) {
  const active = document.activeElement;
  if (
    active !== applyButton &&
    active !== departureSummary &&
    active !== defaultButton
  )
    return;
  element.focus({ preventScroll: true });
  // The separate departure request can finish after the save fails and
  // push Retry below the navigation. Respect focus moving elsewhere.
  const observer = new ResizeObserver(() => {
    if (element.matches(":focus-within"))
      element.scrollIntoView({ block: "nearest" });
  });
  observer.observe(element);
  if (departureSummary) observer.observe(departureSummary);
  return () => observer.disconnect();
}

function revealPlannerControl(event: FocusEvent) {
  const control = event.target;
  if (!(control instanceof HTMLElement) || !control.matches(":focus-visible"))
    return;

  const toolbar = applyButton?.closest(".compact-toolbar");
  const sticky = toolbar && getComputedStyle(toolbar).position === "sticky";
  revealControl(control, sticky ? toolbar.getBoundingClientRect().bottom : 0);
}

function revealControl(control: HTMLElement, toolbarBottom = 0) {
  const nav = document.querySelector("[data-mobile-primary-navigation]");
  const header = document.querySelector("[data-shell-topbar]");
  // Closing the picker can briefly shift the sticky header offscreen.
  const top =
    Math.max(header?.getBoundingClientRect().height ?? 0, toolbarBottom) + 4;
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
    loadedBus &&
    from !== null &&
    to !== null &&
    busJourney(loadedBus, from, to)
  ) {
    url.searchParams.set("from", String(from));
    url.searchParams.set("to", String(to));
  } else {
    url.searchParams.delete("from");
    url.searchParams.delete("to");
  }
  replaceState(url, page.state);
}

// Looking up a different direction must not save a preference or submit draft filters.
function previewJourney(startCampusId: number, endCampusId: number) {
  applied = { ...selection, startCampusId, endCampusId };
  // An old route filter or a pending direction must not hide the return trip.
  draft = undefined;
  tableDraft = {};
  tableFilters = {};
  plannerControlsOpen = false;
  setJourneyUrl(startCampusId, endCampusId);
}

function previewReturn() {
  if (canReverse && originCampusId !== null && destinationCampusId !== null)
    previewJourney(destinationCampusId, originCampusId);
}

function applyFilters(event: SubmitEvent) {
  event.preventDefault();
  if (!busPlannerReady) return;
  const next = plannerDraft;
  const journeyChanged =
    next.startCampusId !== originCampusId ||
    next.endCampusId !== destinationCampusId;
  const departedChanged =
    next.showDepartedTrips !== selection.showDepartedTrips;
  applied = next;
  draft = undefined;
  tableFilters = tableDraft;
  plannerControlsOpen = false;
  // Return to the live departure only for a new journey. Timetable filters
  // and background updates should leave the reader in place.
  if (journeyChanged) {
    setJourneyUrl(next.startCampusId, next.endCampusId);
    departureSummary?.focus({ preventScroll: true });
    departureSummary?.scrollIntoView({ block: "nearest" });
  }
  if (departedChanged && savedPreference) {
    preferences.save({
      ...(preferences.pending ?? preferences.saved ?? savedPreference),
      showDepartedTrips: next.showDepartedTrips,
    });
  }
}

function saveJourney(next: BusSelection) {
  const { startCampusId, endCampusId, showDepartedTrips } = next;
  if (!loadedBus || !busJourney(loadedBus, startCampusId, endCampusId)) return;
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
    {#if busPlannerReady && originCampusId !== null && destinationCampusId !== null}
      <div class="grid min-w-0 gap-x-6 gap-y-2 border-b pb-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <BusTabNextDepartures bind:ref={departureSummary} {busCopy} {originCampusId} {destinationCampusId} reverseBusStops={previewReturn}
          {canReverse} direct={routes.length>0}
          origin={loadedBus.campuses.find(c=>c.id===originCampusId)?.namePrimary}
          destination={loadedBus.campuses.find(c=>c.id===destinationCampusId)?.namePrimary}
        />
        <div class="order-first grid min-w-0 content-start gap-1 lg:order-last">
          {#key viewer}
            <BusCampusPicker bus={loadedBus} copy={busCopy} origin={originCampusId} destination={destinationCampusId} {viewer} choose={previewJourney} {canReverse}/>
          {/key}
          {#if canSave}
            <div class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
              {#if usual && usual.startCampusId === originCampusId && usual.endCampusId === destinationCampusId}
                <span class="inline-flex min-h-11 items-center text-muted-foreground">{busCopy.defaultJourney} · {usual.label}</span>
              {:else}
                {#if usual}
                  <Button class="min-h-11 max-w-full whitespace-normal px-2 md:min-h-11" variant="ghost" onclick={()=>usual && previewJourney(usual.startCampusId,usual.endCampusId)}>
                    {busCopy.defaultJourney} · {usual.label}
                  </Button>
                {/if}
                {#if routes.length}
                  <Button class="min-h-11 px-2 text-primary-text md:min-h-11" variant="ghost" bind:ref={defaultButton} onclick={()=>saveJourney(selection)}>{busCopy.saveJourney}</Button>
                {/if}
              {/if}
            </div>
            {#if storageFailed}<p role="status" class="text-sm text-destructive-text">{busCopy.storageFailed}</p>{/if}
          {/if}
        </div>
      </div>
    {/if}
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
        <div class="compact-toolbar top-[calc(3.75rem+1px)] z-10 flex @min-[15rem]/planner:[@media(min-height:28rem)]:sticky min-w-0 flex-wrap items-center gap-x-3 gap-y-1 bg-background sm:gap-x-6">
          <div class="flex min-w-0 flex-wrap items-center gap-x-4 @max-[18rem]/planner:[&_svg]:hidden">
            <Popover.Trigger>
              {#snippet render({ props })}
                <Button {...props} variant="outline" class="group h-11 gap-1 px-2 md:min-h-11 max-[22rem]:[&_svg]:hidden">
                  {busCopy.changeRoute}
                  <ChevronDownIcon data-icon="inline-end" class="group-aria-expanded:rotate-180" aria-hidden="true" />
                </Button>
              {/snippet}
            </Popover.Trigger>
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
            {#if preferences.status === "saving"}
              <span class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Spinner class="size-4" />
                {busCopy.preferences.saving}
              </span>
            {/if}
          </div>
        </div>
        <Popover.Content inline role="dialog" aria-label={busCopy.changeRoute} class="z-auto w-full min-w-0 bg-background p-2 shadow-none">
          <div class="@container/journey" onfocusin={revealPlannerControl} {@attach revealPlanner}>
            <BusTabSettings
              bus={loadedBus}
              {busCopy}
              {busPlannerReady}
              selection={plannerDraft}
              onchange={updatePlanner}
              {reverseBusStops}
            />
          </div>
        </Popover.Content>
      </Popover.Root>
    </form>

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

    <Collapsible bind:open={timetableOpen} class="group/full-timetable">
      <h2 class="text-base font-medium">
        <span class="hidden lg:inline">{timetableTitle}</span>
        <CollapsibleTrigger>
          {#snippet render({ props })}
            <Button
              {...props}
              class="h-auto min-h-11 w-full justify-between text-left whitespace-normal lg:hidden"
              variant="outline"
            >
              {timetableTitle}
              <span class="sr-only">{timetableOpen ? busCopy.hideFullTimetable : busCopy.fullTimetable}</span>
              <ChevronDownIcon data-icon="inline-end" class="transition-transform group-data-open/full-timetable:rotate-180" />
            </Button>
          {/snippet}
        </CollapsibleTrigger>
      </h2>
      <CollapsiblePanel class="data-closed:hidden lg:!block" keepMounted>
        <div class="min-w-0 pt-3">
          <BusTabTimetable
            bus={loadedBus}
            {busApplicableRoutes}
            hasUnfilteredRoutes={routes.length > 0}
            {busCopy}
            {busNextTripHighlightKey}
            {busPlannerReady}
            {busShowsEstimatedHint}
            reverseBusStops={canReverse ? previewReturn : undefined}
            filterValues={tableDraft}
            onFilterChange={updateFilters}
            {formId}
          />
        </div>
      </CollapsiblePanel>
    </Collapsible>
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
