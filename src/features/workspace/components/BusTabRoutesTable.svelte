<script lang="ts">
import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import { onMount, type Snippet } from "svelte";
import TableFieldFilter from "#lib/components/TableFieldFilter.svelte";
import Table from "#lib/components/ui/table/table.svelte";
import { cn } from "#lib/utils.js";
import BusRouteDescription from "@/features/bus/components/BusRouteDescription.svelte";
import { sortApplicableTrips } from "@/features/bus/lib/bus-applicable-route-helpers";
import type { BusApplicableRoute } from "@/features/bus/lib/bus-client";
import { busStopFilterFields } from "@/features/bus/lib/bus-table-filters";
import {
  busStopTimeLabel,
  busTimetableColumns,
  groupBusDepartures,
} from "@/features/workspace/lib/bus";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
export let busNextTripHighlightKey: string | null;
export let routes: BusApplicableRoute[];
export let label: string;
export let filterValues: Record<string, string>;
export let onFilterChange: (patch: Record<string, string>) => void;
export let formId: string;
export let busCopy: WorkspaceBusCopy;
export let empty: Snippet;

let canScrollLeft = false;
let canScrollRight = false;
let tableRegion: HTMLDivElement;

$: columns = busTimetableColumns(routes);
$: trips = sortApplicableTrips(routes.flatMap((route) => route.visibleTrips));
$: tableMinWidth = `${6.5 + columns.length * 4}rem`;

onMount(() => {
  const scroller = tableRegion.querySelector<HTMLElement>(
    '[data-slot="table-container"]',
  );
  const table = scroller?.querySelector("table");
  if (!scroller || !table) return;

  const updateScrollCues = () => {
    canScrollLeft = scroller.scrollLeft > 1;
    canScrollRight =
      scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1;
  };
  const resizeObserver = new ResizeObserver(updateScrollCues);

  scroller.addEventListener("scroll", updateScrollCues, { passive: true });
  resizeObserver.observe(scroller);
  resizeObserver.observe(table);
  updateScrollCues();

  return () => {
    scroller.removeEventListener("scroll", updateScrollCues);
    resizeObserver.disconnect();
  };
});
</script>

<section class="min-w-0">
  <div
    bind:this={tableRegion}
    class="@container/trips relative min-w-0"

    style="--table-min-width: {tableMinWidth}"
  >
    <Table class="min-w-[var(--table-min-width)] @max-[24rem]/trips:[--table-cell-inset:0.375rem]">
      <caption class="sr-only">{label}</caption>
      {#if trips.length}
        <thead>
          <tr>
            <th scope="col" class="w-[38%] @max-[18rem]/trips:w-[6.5rem]">{busCopy.line}</th>
            {#each columns as campus, i (campus.id)}
              <th scope="col" class="text-left">
                <TableFieldFilter
                  label={i === 0 ? busCopy.leaves : i === 1 ? busCopy.arrives : campus.namePrimary}
                  fields={busStopFilterFields(campus.id, campus.namePrimary, busCopy)}
                  values={filterValues}
                  onchange={onFilterChange}
                  labels={busCopy.tableFilters}
                  idPrefix={`bus-stop-${campus.id}`}
                  {formId}
                />
              </th>
            {/each}
          </tr>
        </thead>
        {#each groupBusDepartures(trips) as group (group.trips[0].trip.id)}
          <tbody class="border-b last:border-0">
            {#each group.trips as trip, index (trip.trip.id)}
              {@const tripKey = `${trip.route.id}:${trip.trip.id}`}
              <tr class={cn(
                trip.status === "departed" && "[&>td]:opacity-60",
                tripKey === busNextTripHighlightKey && "bg-accent/40 hover:bg-accent/60",
              )}>
                {#if index === 0}
                  <th scope="rowgroup" rowspan={group.trips.length} class="whitespace-normal break-keep wrap-anywhere py-2 text-balance">
                    <BusRouteDescription description={trip.route.descriptionPrimary} origin={trip.startStop.campus.namePrimary} destination={trip.endStop.campus.namePrimary} />
                  </th>
                {/if}
                {#each columns as campus, i (campus.id)}
                  {@const stopTime = i === 0 ? trip.startTime : i === 1 ? trip.endTime :
                    trip.stopTimes.find(stop => stop.campusId === campus.id &&
                      stop.stopOrder > trip.startStop.stopOrder && stop.stopOrder < trip.endStop.stopOrder)}
                  <td class="text-left tabular-nums">
                    {#if stopTime}{busStopTimeLabel(stopTime)}{/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        {/each}
      {:else}
        <tbody><tr><td>{@render empty()}</td></tr></tbody>
      {/if}
    </Table>
    {#if canScrollLeft}
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 left-0 z-10 flex w-10 items-center bg-gradient-to-r from-background to-transparent pl-1"

      >
        <ChevronLeftIcon class="size-4 rounded-full bg-background/90 text-muted-foreground shadow-sm" />
      </div>
    {/if}
    {#if canScrollRight}
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 right-0 z-10 flex w-10 items-center justify-end bg-gradient-to-l from-background to-transparent pr-1"

      >
        <ChevronRightIcon class="size-4 rounded-full bg-background/90 text-muted-foreground shadow-sm" />
      </div>
    {/if}
  </div>
</section>
