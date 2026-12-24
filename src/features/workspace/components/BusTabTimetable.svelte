<script lang="ts">
import EmptyState from "#lib/components/EmptyState.svelte";
import type { BusApplicableRoute } from "@/features/bus/lib/bus-client";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
import BusTabRoutesTable from "./BusTabRoutesTable.svelte";

let {
  filterValues,
  onFilterChange,
  formId,
  busApplicableRoutes,
  hasUnfilteredRoutes,
  busCopy,
  busNextTripHighlightKey,
  originOnly,
}: {
  filterValues: Record<string, string>;
  onFilterChange: (patch: Record<string, string>) => void;
  formId: string;
  busApplicableRoutes: BusApplicableRoute[];
  hasUnfilteredRoutes: boolean;
  busCopy: WorkspaceBusCopy;
  busNextTripHighlightKey: string | null;
  originOnly: boolean;
} = $props();

const visibleRoutes = $derived(
  busApplicableRoutes.some((route) => route.visibleTrips.length)
    ? busApplicableRoutes
    : [],
);
</script>

<BusTabRoutesTable
  {busNextTripHighlightKey}
  routes={visibleRoutes}
  label={busCopy.workspaceTitle}
  {filterValues}
  {onFilterChange}
  {formId}
  {busCopy}
  {originOnly}
>
  {#snippet empty()}
    {#if busApplicableRoutes.length}
      <EmptyState description={busApplicableRoutes.some((route) => route.totalTrips)
        ? busCopy.planner.emptyDeparted
        : busCopy.planner.emptySchedule} />
    {:else if hasUnfilteredRoutes}
      <EmptyState description={busCopy.planner.emptyFiltered} />
    {:else}
      <EmptyState description={busCopy.planner.empty} />
    {/if}
  {/snippet}
</BusTabRoutesTable>
