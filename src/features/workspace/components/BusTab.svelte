<script lang="ts">
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/svelte/collapsible";
import { onMount } from "svelte";
import { latestRead } from "#lib/browser/latest-read.svelte.js";
import EmptyState from "#lib/components/EmptyState.svelte";
import TableColumnHeader from "#lib/components/TableColumnHeader.svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import * as Field from "#lib/components/ui/field/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { Spinner } from "#lib/components/ui/spinner/index.js";
import {
  buildApplicableBusRoutes,
  getDefaultBusSelection,
  resolveClientBusDayType,
} from "@/features/bus/lib/bus-client";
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
import BusTabNextDepartures from "./BusTabNextDepartures.svelte";
import BusTabSettings from "./BusTabSettings.svelte";
import BusTabTimetable from "./BusTabTimetable.svelte";

const RECENT_BUS_ROUTE_KEY = "life-ustc:recent-bus-route:v1";
const formId = "bus-table-filters";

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
  if (!savedPreference) recent = recentRoute();
  const timer = window.setInterval(() => {
    now = new Date();
  }, 60_000);
  return () => window.clearInterval(timer);
});

let timetableOpen = $state(true);
let plannerControlsOpen = $state(false);
let tableDraft = $state.raw<Record<string, string>>({});
let tableFilters = $state.raw<Record<string, string>>({});
let applied = $state.raw<BusSelection>();
let draft = $state.raw<BusSelection>();
const referenceTime = $derived(now ?? new Date(loadedBus?.fetchedAt ?? 0));
const selection = $derived.by((): BusSelection => {
  if (applied) return applied;
  const preference = savedPreference ?? recent;
  return {
    ...(loadedBus
      ? getDefaultBusSelection(loadedBus, preference ?? null)
      : { startCampusId: null, endCampusId: null }),
    dayType: resolveClientBusDayType(referenceTime),
    showDepartedTrips: preference?.showDepartedTrips ?? false,
  };
});
const plannerDraft = $derived(draft ?? selection);
const originCampusId = $derived(selection.startCampusId);
const destinationCampusId = $derived(selection.endCampusId);
const routes = $derived(
  loadedBus
    ? buildApplicableBusRoutes({
        data: loadedBus,
        dayType: selection.dayType,
        originCampusId,
        destinationCampusId,
        showDepartedTrips: selection.showDepartedTrips,
        now: referenceTime,
      })
    : [],
);
const busApplicableRoutes = $derived(
  filterBusTableRoutes(routes, tableFilters),
);
const busNextTripHighlightKey = $derived(
  nextBusTripHighlightKey(busApplicableRoutes),
);
const busShowsEstimatedHint = $derived(
  hasEstimatedBusTimes(
    loadedBus ?? null,
    busApplicableRoutes,
    selection.dayType,
  ),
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

function retrySave() {
  applyButton?.focus({ preventScroll: true });
  void preferences.retry();
}

function showSaveError(element: HTMLElement) {
  if (document.activeElement === applyButton)
    element.scrollIntoView({ block: "nearest" });
}

function applyFilters(event: SubmitEvent) {
  event.preventDefault();
  if (!busPlannerReady) return;
  const next = plannerDraft;
  applied = next;
  draft = undefined;
  tableFilters = tableDraft;
  plannerControlsOpen = false;
  const { startCampusId, endCampusId, showDepartedTrips } = next;
  if (savedPreference) {
    preferences.save({
      preferredOriginCampusId: startCampusId,
      preferredDestinationCampusId: endCampusId,
      showDepartedTrips,
    });
  } else if (viewer === null && startCampusId != null && endCampusId != null) {
    setLocalStorageItem(
      RECENT_BUS_ROUTE_KEY,
      JSON.stringify({ startCampusId, endCampusId }),
    );
  }
}

function clearFilters() {
  beginEdit();
  tableDraft = {};
  draft = undefined;
}
</script>

<div class="grid min-w-0 gap-3">
  {#if loadedBus}
    {#if busPlannerReady && originCampusId !== null && destinationCampusId !== null}
      <BusTabNextDepartures {busCopy} compact {originCampusId} {destinationCampusId} {reverseBusStops} />
    {/if}
    <form class="compact-toolbar" id={formId} onsubmit={applyFilters} data-slot="collection-header">
      <Field.Group class="flex-row flex-wrap items-center gap-3">
        <TableColumnHeader label={busCopy.changeRoute} active={true} bind:open={plannerControlsOpen}>
          <BusTabSettings
            bus={loadedBus}
            {busCopy}
            {busPlannerReady}
            selection={plannerDraft}
            onchange={updatePlanner}
            {reverseBusStops}
          />
        </TableColumnHeader>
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
        <Button bind:ref={applyButton} type="submit" disabled={!busPlannerReady}>{busCopy.applyFilters}</Button>
        <Button variant="outline" onclick={clearFilters}>{busCopy.clear}</Button>
        {#if preferences.status === "saving"}
          <span class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Spinner class="size-4" />
            {busCopy.preferences.saving}
          </span>
        {/if}
      </Field.Group>
    </form>

    {#if preferences.status === "failed" || preferences.status === "session-changed"}
      <Alert.Root variant="destructive" class="flex scroll-mb-3 flex-wrap items-center gap-x-4 gap-y-2" {@attach showSaveError}>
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
      <CollapsibleTrigger>
        {#snippet render({ props })}
          <Button {...props} class="h-11 w-full justify-between lg:hidden" variant="outline">
            {timetableOpen ? busCopy.hideFullTimetable : busCopy.fullTimetable}
            <ChevronDownIcon data-icon="inline-end" class="transition-transform group-data-open/full-timetable:rotate-180" />
          </Button>
        {/snippet}
      </CollapsibleTrigger>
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
