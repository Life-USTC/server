<script lang="ts">
import BackLink from "#lib/components/BackLink.svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import BusMapPageHeader from "@/features/bus/components/BusMapPageHeader.svelte";
import BusMapVehicleGlyph from "@/features/bus/components/BusMapVehicleGlyph.svelte";
import BusTransitSvg from "@/features/bus/components/BusTransitSvg.svelte";
import type {
  BusMapCopy,
  BusMapData,
  BusMapDayTypeLabels,
} from "@/features/bus/lib/bus-map-types";
import {
  buildBusMapViewState,
  focusBusJourney,
} from "@/features/bus/lib/bus-map-view-state";
export let backHref: string;
export let copy: BusMapCopy & { allRoutes: string };
export let dayTypeLabels: BusMapDayTypeLabels;
export let network: BusMapData | null;
export let journey: { from: number; to: number } | null;
export let refreshing: boolean;
export let refreshMap: () => void | Promise<void>;

let hoveredRoute: number | null = null;
let showAll = false;
$: focused = network && journey && focusBusJourney(network, journey);
$: mapData = focused && !showAll ? focused.data : network;
$: busMapView = buildBusMapViewState(mapData, dayTypeLabels);
</script>

<style>
  @keyframes -global-dash-march {
    to {
      stroke-dashoffset: -12;
    }
  }
  .bus-map-page {
    /* Reserve the shared topbar and its border, content padding, and the
       mobile primary bar/safe area. */
    height: calc(100dvh - 3.75rem - 1px - 2rem - 4rem - env(safe-area-inset-bottom));
    min-height: 20rem;
  }

  .bus-map-canvas {
    container-type: size;
  }

  @media (min-width: 1024px) {
    .bus-map-page {
      height: calc(100dvh - 3.75rem - 1px - 2rem);
    }
  }
</style>

<section class="bus-map-page grid grid-rows-[auto_auto_auto_minmax(0,1fr)] gap-3">
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <BackLink href={backHref} label={copy.backToBus} />
    {#if focused}
      <Button class="min-h-11 md:min-h-11" variant={showAll ? "outline" : "primary"} aria-pressed={!showAll} onclick={() => showAll = false}>{focused.label}</Button>
      <Button class="min-h-11 md:min-h-11" variant={showAll ? "primary" : "outline"} aria-pressed={showAll} onclick={() => showAll = true}>{copy.allRoutes}</Button>
    {/if}
  </div>
  <BusMapPageHeader
    {copy}
    {refreshMap}
    {refreshing}
  />

  <div class="grid min-w-0 gap-2 text-sm" >
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <strong>{copy.legend.title}</strong>
      <span class="inline-flex items-center gap-2"><span class="h-0.5 w-5 bg-blue-600" aria-hidden="true"></span>{copy.legend.route}</span>
      <span class="inline-flex items-center gap-2"><svg width="24" height="16" viewBox="-12 -8 24 16" aria-hidden="true"><BusMapVehicleGlyph x={0} y={0} angle={0} color="#0969da" /></svg>{copy.legend.enRoute}</span>
      <span class="inline-flex items-center gap-2"><svg width="24" height="16" viewBox="-12 -8 24 16" aria-hidden="true"><BusMapVehicleGlyph x={0} y={0} angle={0} color="#0969da" opacity={0.85} /></svg>{copy.legend.departingSoon}</span>
    </div>
    <p class="text-muted-foreground">{copy.interactionHint}</p>
  </div>

  {#if !mapData}
    <EmptyState title={copy.noData} description={copy.noDataDescription} />
  {:else}
    <div class="bus-map-canvas flex min-h-0 min-w-0 items-start justify-center">
      <BusTransitSvg
        activeRouteIds={busMapView.activeRouteIds}
        allRouteIds={busMapView.allRouteIds}
        {copy}
        departingSoonTrips={busMapView.departingSoonTrips}
        departingTripsByCampus={busMapView.departingTripsByCampus}
        enRouteTrips={busMapView.enRouteTrips}
        bind:hoveredRoute
        {mapData}
        positions={busMapView.positions}
        routePaths={busMapView.routePaths}
        stations={busMapView.stations}
        viewBox={busMapView.viewBox}
      />
    </div>
  {/if}
</section>
