<script lang="ts">
import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
import { Button } from "#lib/components/ui/button/index.js";
import type { BusApplicableRoute } from "@/features/bus/lib/bus-applicable-routes";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import { formatMessage } from "@/shared/lib/format-message";
import {
  busBoardingName,
  busStopTimeLabel,
  busTripWindow,
  findBusDeparture,
} from "../lib/bus";
import type { WorkspaceBusCopy } from "../lib/bus-tab-types";

interface Props {
  item: BusApplicableRoute;
  selectedTrip: number | null;
  live: boolean;
  includeDeparted: boolean;
  backLabel: string;
  busCopy: WorkspaceBusCopy;
  thumbnails: ShuttleThumbnails;
  translated: boolean;
  onBack: () => void;
}

let {
  item,
  selectedTrip,
  live,
  includeDeparted,
  backLabel,
  busCopy,
  thumbnails,
  translated,
  onBack,
}: Props = $props();

let earlier = $state<boolean>();
let later = $state(false);
const showEarlier = $derived(earlier ?? includeDeparted);
const visible = $derived(
  busTripWindow(item.allTrips, live, showEarlier, later, selectedTrip),
);
const next = $derived(findBusDeparture(item.allTrips, live));
const highlighted = $derived(selectedTrip ?? (live ? next?.trip.id : null));
const boarding = $derived(
  item.allTrips.find(({ trip }) => trip.id === selectedTrip) ??
    next ??
    item.allTrips[0],
);
</script>

<section data-bus-route-timetable aria-labelledby="bus-route-title" class="grid min-w-0 gap-2">
  <div class="flex flex-wrap items-center justify-between gap-x-2">
    <Button variant="ghost" class="-ms-2 min-h-11 min-w-0 max-w-full px-2 text-left whitespace-normal text-primary-text" data-bus-back onclick={onBack}>
      <ChevronLeftIcon /><span class="min-w-0 wrap-anywhere">{backLabel}</span>
    </Button>
    <span class="text-xs text-muted-foreground">{formatMessage(busCopy.board.tripCount, { count: item.totalTrips })}</span>
  </div>
  <h2 id="bus-route-title" data-bus-focus="route" tabindex="-1" class="flex flex-wrap items-center gap-1.5 text-lg font-semibold">
    {item.route.stops[0].campus.namePrimary}<ArrowRightIcon size={16} aria-hidden="true" />{item.route.stops.at(-1)?.campus.namePrimary}
  </h2>
  {#if boarding}
    <p class="text-xs text-muted-foreground">{formatMessage(busCopy.board.boarding, { stop: busBoardingName(thumbnails, boarding, translated) })}</p>
  {/if}
  {#if visible.earlierCount}
    <Button variant="ghost" class="min-h-11 w-full min-w-0 whitespace-normal text-primary-text" data-bus-earlier
      aria-expanded={showEarlier} onclick={() => earlier = !showEarlier}>
      {showEarlier ? busCopy.board.hideEarlier : formatMessage(busCopy.board.showEarlier, { count: visible.earlierCount })}
    </Button>
  {/if}
  <div class="overflow-x-auto">
    <table aria-labelledby="bus-route-title" style:min-width={`${item.route.stops.length * 3.3}rem`} class="w-full table-fixed border-separate border-spacing-0 text-center text-sm tabular-nums">
      <thead>
        <tr>
          {#each item.route.stops as { campus, stopOrder } (stopOrder)}
            <th scope="col" class="border-b pb-3 text-xs font-semibold align-bottom">
              <span class:boarding-stop={stopOrder === item.startStop.stopOrder} class="stop">{campus.namePrimary}</span>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each visible.rows as trip (trip.trip.id)}
          <tr class={trip.trip.id === highlighted ? "bg-primary/10" : ""}
            class:text-primary-text={trip.trip.id === highlighted}
            class:text-muted-foreground={trip.trip.id !== highlighted && trip.status === "departed"}
            data-bus-timetable-trip={trip.trip.id}>
            {#each trip.stopTimes as stop (stop.stopOrder)}
              <td class="border-b px-0.5 py-3" class:font-semibold={stop.stopOrder === item.startStop.stopOrder || trip.trip.id === highlighted}>{busStopTimeLabel(stop)}</td>
            {/each}
          </tr>
          {#if trip.trip.serviceInfo?.via}
            <tr>
              <td colspan={item.route.stops.length} class="px-2 py-1 text-start text-xs text-muted-foreground">
                {busStopTimeLabel(trip.stopTimes[0])} · {trip.trip.serviceInfo.via}
              </td>
            </tr>
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
  {#if live && !next}
    <p class="text-xs text-muted-foreground">{busCopy.board.noMoreTrips}</p>
  {/if}
  {#if visible.laterCount}
    <Button variant="ghost" class="min-h-11 w-full min-w-0 whitespace-normal text-primary-text" data-bus-later
      aria-expanded={later} onclick={() => later = !later}>
      {later ? busCopy.board.hideLater : formatMessage(busCopy.board.showLater, { count: visible.laterCount })}
    </Button>
  {/if}
</section>

<style>
.stop {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  overflow-wrap: anywhere;
}
.stop::after {
  position: relative;
  width: 0.55rem;
  height: 0.55rem;
  border: 2px solid var(--primary-text);
  border-radius: 50%;
  background-color: var(--background);
  content: "";
}
th:not(:last-child) .stop::before {
  position: absolute;
  inset-inline-start: 50%;
  bottom: 3px;
  width: 100%;
  height: 2px;
  background-color: var(--primary-text);
  content: "";
}
.boarding-stop {
  color: var(--primary-text);
}
.boarding-stop::after {
  background-color: var(--primary-text);
}
</style>
