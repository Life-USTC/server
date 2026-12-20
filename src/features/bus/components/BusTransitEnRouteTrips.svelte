<script lang="ts">
import BusMapVehicleGlyph from "@/features/bus/components/BusMapVehicleGlyph.svelte";
import {
  computeBusTransform,
  routeColor,
} from "@/features/bus/components/bus-transit-map-layout";
import type {
  BusMapActiveTrip,
  BusMapRoutePath,
} from "@/features/bus/lib/bus-map-types";

export let allRouteIds: number[];
export let enRouteTrips: BusMapActiveTrip[];
export let hoveredRoute: number | null;
export let routePaths: Map<number, BusMapRoutePath>;
</script>

{#each enRouteTrips as trip (trip.tripId)}
  {@const path = routePaths.get(trip.routeId)}
  {@const transform = path && computeBusTransform(trip, path.points)}
  {#if transform}
    <BusMapVehicleGlyph
      animate
      angle={transform.angle}
      color={routeColor(trip.routeId, allRouteIds)}
      onHover={() => {
        hoveredRoute = trip.routeId;
      }}
      x={transform.x}
      y={transform.y}
    />
  {/if}
{/each}
