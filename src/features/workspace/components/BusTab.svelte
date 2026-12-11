<script lang="ts">
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import { onMount } from "svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import TableColumnHeader from "#lib/components/TableColumnHeader.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import {
  busStopFilterFields,
  filterBusTableRoutes,
} from "@/features/bus/lib/bus-table-filters";
import {
  hasEstimatedBusTimes,
  nextBusTripHighlightKey,
} from "@/features/workspace/lib/bus";
import { createBusTabState } from "@/features/workspace/lib/bus-tab-state";
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import BusTabNextDepartures from "./BusTabNextDepartures.svelte";
import BusTabSettings from "./BusTabSettings.svelte";
import BusTabTimetable from "./BusTabTimetable.svelte";

const RECENT_BUS_ROUTE_KEY = "life-ustc:recent-bus-route:v1";

export let busCopy: WorkspaceBusCopy;
export let bus: WorkspaceBusData | null;
export let compact = false;
export let savePreferences = false;
export let showPageHeader = false;
export let onPlannerChange: (() => void) | undefined = undefined;

let loadedBus: WorkspaceBusData | null = bus;
let busStateVersion = 0;
let busDayType: "weekday" | "saturday" | "sunday" = "weekday";
let busPlannerReady = false;
let busNow = new Date(0);
let originCampusId: number | null = null;
let destinationCampusId: number | null = null;
let timetableOpen = true;
let plannerControlsOpen = false;
let tableDraft: Record<string, string> = {};
let tableFilters: Record<string, string> = {};
let plannerDraft = {
  startCampusId: null as number | null,
  endCampusId: null as number | null,
  dayType: "weekday" as "weekday" | "saturday" | "sunday",
  showDepartedTrips: false,
};
let draftInitialized = false;
const formId = "bus-table-filters";
let busLoading = !bus;
let busLoadFailed = false;
let busController: AbortController | null = null;
const state = createBusTabState({
  getBus: () => loadedBus,
  getBusCopy: () => busCopy,
  getSavePreferences: () => savePreferences,
  getFixedClock: () => false,
  invalidate: () => {
    busStateVersion += 1;
  },
});
let busApplicableRoutes: ReturnType<typeof state.applicableRoutes> = [];

async function loadPublicBusData() {
  if (loadedBus) return;
  busController?.abort();
  const controller = new AbortController();
  busController = controller;
  busLoading = true;
  busLoadFailed = false;
  try {
    const response = await fetch("/api/catalog/bus", {
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!response.ok) {
      busLoadFailed = true;
      return;
    }
    const result = (await response.json()) as WorkspaceBusData;
    if (controller.signal.aborted) return;
    loadedBus = result;
    state.initializeWhenNeeded();
    restoreRecentRoute();
    synchronizeDraft();
  } catch {
    if (!controller.signal.aborted) busLoadFailed = true;
  } finally {
    if (!controller.signal.aborted) busLoading = false;
  }
}

function restoreRecentRoute() {
  if (savePreferences || !loadedBus) return;

  try {
    const stored = JSON.parse(
      getLocalStorageItem(RECENT_BUS_ROUTE_KEY) ?? "null",
    ) as {
      endCampusId?: unknown;
      startCampusId?: unknown;
    } | null;
    if (
      typeof stored?.startCampusId !== "number" ||
      typeof stored.endCampusId !== "number"
    ) {
      return;
    }

    const hasRoute = loadedBus.routes.some((route) => {
      const startIndex = route.stops.findIndex(
        (stop) => stop.campus.id === stored.startCampusId,
      );
      const endIndex = route.stops.findIndex(
        (stop) => stop.campus.id === stored.endCampusId,
      );
      return startIndex >= 0 && endIndex > startIndex;
    });
    if (!hasRoute) return;

    state.actions.selectBusStart(stored.startCampusId);
    state.actions.selectBusEnd(stored.endCampusId);
  } catch {
    removeLocalStorageItem(RECENT_BUS_ROUTE_KEY);
  }
}

function saveRecentRoute() {
  if (
    savePreferences ||
    state.values.busStartCampusId == null ||
    state.values.busEndCampusId == null
  ) {
    return;
  }

  setLocalStorageItem(
    RECENT_BUS_ROUTE_KEY,
    JSON.stringify({
      endCampusId: state.values.busEndCampusId,
      startCampusId: state.values.busStartCampusId,
    }),
  );
}

function synchronizeDraft() {
  plannerDraft = {
    startCampusId: state.values.busStartCampusId,
    endCampusId: state.values.busEndCampusId,
    dayType: state.values.busDayType,
    showDepartedTrips: state.values.busShowDepartedTrips,
  };
  draftInitialized = true;
}

function updateFilters(patch: Record<string, string>) {
  onPlannerChange?.();
  tableDraft = { ...tableDraft, ...patch };
}

function reverseBusStops() {
  onPlannerChange?.();
  plannerDraft = {
    ...plannerDraft,
    startCampusId: plannerDraft.endCampusId,
    endCampusId: plannerDraft.startCampusId,
  };
  plannerControlsOpen = true;
}

function selectBusEnd(campusId: number) {
  onPlannerChange?.();
  plannerDraft = {
    ...plannerDraft,
    endCampusId: campusId,
    startCampusId:
      plannerDraft.startCampusId === campusId
        ? plannerDraft.endCampusId
        : plannerDraft.startCampusId,
  };
}

function selectBusStart(campusId: number) {
  onPlannerChange?.();
  plannerDraft = {
    ...plannerDraft,
    startCampusId: campusId,
    endCampusId:
      plannerDraft.endCampusId === campusId
        ? plannerDraft.startCampusId
        : plannerDraft.endCampusId,
  };
}

function applyFilters(event: SubmitEvent) {
  event.preventDefault();
  if (!busPlannerReady) return;
  onPlannerChange?.();
  tableFilters = { ...tableDraft };
  state.actions.applyBusFilters(plannerDraft);
  saveRecentRoute();
  plannerControlsOpen = false;
}

function clearFilters() {
  onPlannerChange?.();
  tableDraft = {};
  synchronizeDraft();
}

onMount(() => {
  const cleanup = state.actions.mount();
  restoreRecentRoute();
  synchronizeDraft();
  void loadPublicBusData();
  return () => {
    busController?.abort();
    cleanup();
  };
});

$: {
  void busStateVersion;
  if (bus) loadedBus = bus;
  state.initializeWhenNeeded();
  busApplicableRoutes = loadedBus
    ? filterBusTableRoutes(state.applicableRoutes(), tableFilters)
    : [];
  busDayType = state.values.busDayType;
  busPlannerReady = state.values.busPlannerReady;
  busNow = state.values.busNow;
  originCampusId = state.values.busStartCampusId;
  destinationCampusId = state.values.busEndCampusId;
  if (!draftInitialized && loadedBus) synchronizeDraft();
}
$: busNextTripHighlightKey = nextBusTripHighlightKey(busApplicableRoutes);
$: busShowsEstimatedHint = hasEstimatedBusTimes(
  loadedBus,
  busApplicableRoutes,
  busDayType,
);
</script>

{#snippet plannerControls()}
  {#if loadedBus}
    <TableColumnHeader label={busCopy.changeRoute} active={true} bind:open={plannerControlsOpen}>
      <BusTabSettings
        bus={loadedBus}
        idPrefix="bus-settings"
        wrapLabels={false}
        {busCopy}
        busDayType={plannerDraft.dayType}
        busEndCampusId={plannerDraft.endCampusId}
        {busPlannerReady}
        busShowDepartedTrips={plannerDraft.showDepartedTrips}
        busStartCampusId={plannerDraft.startCampusId}
        {reverseBusStops}
        {selectBusEnd}
        {selectBusStart}
        setBusDayType={(dayType) => { onPlannerChange?.(); plannerDraft = { ...plannerDraft, dayType }; }}
        toggleBusDepartedTrips={() => { onPlannerChange?.(); plannerDraft = { ...plannerDraft, showDepartedTrips: !plannerDraft.showDepartedTrips }; }}
      />
    </TableColumnHeader>
  {/if}
{/snippet}

<div class="grid min-w-0 gap-5">
  {#if showPageHeader}
    <div class="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div class="grid gap-1">
        <h2 class="section-heading">{busCopy.workspaceTitle}</h2>
      </div>
    </div>
  {/if}

  {#if loadedBus}
    <div  class="grid min-w-0 gap-3">
      {#if busPlannerReady && originCampusId !== null && destinationCampusId !== null}
        <BusTabNextDepartures {busCopy} {compact} {originCampusId} {destinationCampusId} now={busNow} {reverseBusStops} />
      {/if}
      <form class="compact-toolbar" id={formId} onsubmit={applyFilters} data-slot="collection-header">
        <Field.Group class="flex-row flex-wrap items-center gap-3">
          {@render plannerControls()}
          <TableFieldFilter label={busCopy.planner.routes} fields={[{ name: "routeId", label: busCopy.planner.routes, options: loadedBus.routes.map((route) => ({ value: String(route.id), label: route.descriptionPrimary })) }]} values={tableDraft} onchange={updateFilters} labels={busCopy.tableFilters} idPrefix="bus-routes" {formId} />
          <TableColumnHeader label={busCopy.route.stops} active={Object.entries(tableDraft).some(([key, value]) => /^(stop|time)\d+$/.test(key) && Boolean(value))}>
            <TableFilterFields fields={loadedBus.campuses.flatMap((campus) => busStopFilterFields(campus.id, campus.namePrimary, busCopy))} values={tableDraft} onchange={updateFilters} labels={busCopy.tableFilters} idPrefix="bus-stops" {formId} />
          </TableColumnHeader>
          <Button type="submit" disabled={!busPlannerReady}>{busCopy.applyFilters}</Button>
          <Button variant="outline" onclick={clearFilters}>{busCopy.clear}</Button>
        </Field.Group>
      </form>
      <Collapsible bind:open={timetableOpen} class="group/full-timetable">
        {#if compact}
          <CollapsibleTrigger>
            {#snippet render({ props })}
              <Button {...props} class="h-11 w-full justify-between lg:hidden" variant="outline">
                {timetableOpen ? busCopy.hideFullTimetable : busCopy.fullTimetable}
                <ChevronDownIcon data-icon="inline-end" class="transition-transform group-data-open/full-timetable:rotate-180" />
              </Button>
            {/snippet}
          </CollapsibleTrigger>
        {/if}
        <CollapsiblePanel class="data-closed:hidden lg:!block" keepMounted>
          <div class="min-w-0 pt-3 lg:pt-0">
            <BusTabTimetable
              bus={loadedBus}
              {busApplicableRoutes}
              {busCopy}
              {busNextTripHighlightKey}
              {busPlannerReady}
              {busShowsEstimatedHint}
              {reverseBusStops}
              showHeader={false}
              filterValues={tableDraft}
              onFilterChange={updateFilters}
              {formId}
            />
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  {:else if busLoadFailed}
    <EmptyState title={busCopy.loadFailed}>
      <Button variant="outline" onclick={() => void loadPublicBusData()}>
        {busCopy.retry}
      </Button>
    </EmptyState>
  {:else if busLoading}
    <div class="grid gap-3" aria-label={busCopy.workspaceTitle} aria-busy="true">
      <Skeleton class="h-12 w-full" />
      <Skeleton class="h-48 w-full" />
    </div>
  {:else}
    <EmptyState title={busCopy.empty} />
  {/if}
</div>
