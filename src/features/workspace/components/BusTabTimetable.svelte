<script lang="ts">
import EmptyState from "#lib/components/EmptyState.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { BusApplicableRoute } from "@/features/bus/lib/bus-client";
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";
import BusTabRoutesTable from "./BusTabRoutesTable.svelte";
import BusTabTimetableNotice from "./BusTabTimetableNotice.svelte";

let {
  filterValues,
  onFilterChange,
  formId,
  bus,
  busApplicableRoutes,
  hasUnfilteredRoutes,
  busCopy,
  busNextTripHighlightKey,
  busPlannerReady,
  busShowsEstimatedHint,
  reverseBusStops,
}: {
  filterValues: Record<string, string>;
  onFilterChange: (patch: Record<string, string>) => void;
  formId: string;
  bus: WorkspaceBusData;
  busApplicableRoutes: BusApplicableRoute[];
  hasUnfilteredRoutes: boolean;
  busCopy: WorkspaceBusCopy;
  busNextTripHighlightKey: string | null;
  busPlannerReady: boolean;
  busShowsEstimatedHint: boolean;
  reverseBusStops?: () => void;
} = $props();

const visibleRoutes = $derived(
  busApplicableRoutes.some((route) => route.visibleTrips.length)
    ? busApplicableRoutes
    : [],
);
</script>

<div class="min-w-0">
  <div class="grid min-w-0 gap-4">
    <BusTabRoutesTable
      {busNextTripHighlightKey}
      routes={visibleRoutes}
      label={busCopy.workspaceTitle}
      {filterValues}
      {onFilterChange}
      {formId}
      {busCopy}
    >
      {#snippet empty()}
        {#if busApplicableRoutes.length}
          <EmptyState description={busApplicableRoutes.some((route) => route.totalTrips)
            ? busCopy.planner.emptyDeparted
            : busCopy.planner.emptySchedule} />
        {:else if hasUnfilteredRoutes}
          <EmptyState description={busCopy.planner.emptyFiltered} />
        {:else}
          <EmptyState description={busCopy.planner.empty}>
            {#if reverseBusStops}
            <Button disabled={!busPlannerReady} variant="outline" onclick={reverseBusStops}>
              {busCopy.planner.emptyReverseAction}
            </Button>
            {/if}
          </EmptyState>
        {/if}
      {/snippet}
    </BusTabRoutesTable>

    <BusTabTimetableNotice
      {bus}
      {busCopy}
      {busShowsEstimatedHint}
    />
  </div>
</div>
