<script lang="ts">
import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import type { Snippet } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type {
  BusApplicableRoute,
  BusApplicableTrip,
} from "@/features/bus/lib/bus-applicable-routes";
import type {
  BusCampusSummary,
  BusRouteSummary,
} from "@/features/bus/lib/bus-types";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import { formatMessage } from "@/shared/lib/format-message";
import { busBoardingName, busStopTimeLabel, busTripWindow } from "../lib/bus";
import type { WorkspaceBusCopy } from "../lib/bus-tab-types";
import BusRouteLink from "./BusRouteLink.svelte";

interface Props {
  origin: BusCampusSummary;
  destination: BusCampusSummary;
  routes: BusApplicableRoute[];
  trips: BusApplicableTrip[];
  nextTrip?: BusApplicableTrip;
  live: boolean;
  includeDeparted: boolean;
  busCopy: WorkspaceBusCopy;
  thumbnails: ShuttleThumbnails;
  translated: boolean;
  onBack: () => void;
  onRoute: (routeId: number, tripId?: number) => void;
  save?: Snippet;
}

let {
  origin,
  destination,
  routes,
  trips,
  nextTrip,
  live,
  includeDeparted,
  busCopy,
  thumbnails,
  translated,
  onBack,
  onRoute,
  save,
}: Props = $props();

const journeyRow =
  "grid grid-cols-[3.4rem_3.5rem_minmax(0,1fr)] items-center gap-[.45rem] tabular-nums [&>:last-child]:text-end @max-[15rem]/bus:grid-cols-2 @max-[15rem]/bus:[&>:last-child]:col-span-2 @max-[15rem]/bus:[&>:last-child]:text-start @min-[736px]/bus:grid-cols-[4rem_4rem_minmax(0,1fr)] @min-[736px]/bus:gap-[.8rem]";
let earlier = $state<boolean>();
let later = $state(false);
const showEarlier = $derived(earlier ?? includeDeparted);
const visible = $derived(busTripWindow(trips, live, showEarlier, later));
const boardingStops = $derived([
  ...new Set(
    trips.map((trip) => busBoardingName(thumbnails, trip, translated)),
  ),
]);
const minutes = $derived(nextTrip?.minutesUntilDeparture);

function tripPath(route: BusRouteSummary) {
  const from = route.stops.findIndex(({ campus }) => campus.id === origin.id);
  const to = route.stops.findIndex(
    ({ campus }) => campus.id === destination.id,
  );
  const via = route.stops
    .slice(from + 1, to)
    .map(({ campus }) => campus.namePrimary);
  const terminal = route.stops.at(-1)?.campus;
  return [
    via.length
      ? formatMessage(busCopy.board.via, {
          stops: via.join(translated ? ", " : "、"),
        })
      : busCopy.board.direct,
    terminal && terminal.id !== destination.id
      ? formatMessage(busCopy.board.toward, {
          destination: terminal.namePrimary,
        })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
</script>

<section data-bus-journey aria-labelledby="bus-journey-title" class="grid min-w-0 gap-1.5">
  <Button variant="ghost" class="-ms-2 min-h-11 min-w-0 max-w-full justify-self-start px-2 text-left whitespace-normal text-primary-text @min-[736px]/bus:hidden"
    data-bus-back onclick={onBack}>
    <ChevronLeftIcon /><span class="min-w-0 wrap-anywhere">{formatMessage(busCopy.board.backToOrigin, { origin: origin.namePrimary })}</span>
  </Button>
  <div class="flex min-h-9 flex-wrap items-center justify-between gap-x-2">
    <h2 id="bus-journey-title" class="inline-flex flex-wrap items-center gap-1.5 text-lg font-semibold leading-snug" tabindex="-1" data-bus-focus="journey">
      {origin.namePrimary}<ArrowRightIcon size={16} aria-hidden="true" />{destination.namePrimary}
    </h2>
    {#if live && trips.length > 0}
      <span class="text-xs font-medium text-primary-text">{nextTrip
        ? minutes
          ? formatMessage(busCopy.board.departIn, { count: minutes })
          : busCopy.board.departingNow
        : busCopy.board.noMoreTrips}</span>
    {/if}
  </div>
  {#if !trips.length}
    <p class="py-5 text-sm text-muted-foreground">{busCopy.noTimetable}</p>
  {:else}
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs text-muted-foreground">
        {boardingStops.length === 1
          ? formatMessage(busCopy.board.boarding, { stop: boardingStops[0] })
          : busCopy.board.varyingBoarding}
        · {formatMessage(busCopy.board.tripCount, { count: trips.length })}
      </p>
      {#if save}{@render save()}{/if}
    </div>
    <div class="{journeyRow} border-b px-2 pb-1 pt-2 text-xs wrap-anywhere text-muted-foreground">
      <span>{busCopy.leaves}</span><span>{busCopy.arrives}</span><span>{busCopy.board.routeColumn}</span>
    </div>
    {#if visible.earlierCount}
      <Button variant="ghost" class="min-h-11 w-full min-w-0 whitespace-normal text-primary-text" data-bus-earlier
        aria-expanded={showEarlier} onclick={() => earlier = !showEarlier}>
        {showEarlier ? busCopy.board.hideEarlier : formatMessage(busCopy.board.showEarlier, { count: visible.earlierCount })}
      </Button>
    {/if}
    <ul>
      {#each visible.rows as trip (trip.trip.id)}
        <li>
          <Button variant="ghost" size="block"
            class="{journeyRow} h-auto w-full min-w-0 rounded-none border-b px-2 py-2.5 text-left text-sm font-normal whitespace-normal {trip === nextTrip && live ? 'rounded-lg border-transparent bg-primary/10 font-semibold text-primary-text' : ''} {trip.status === 'departed' ? 'text-muted-foreground' : ''}"
            data-bus-trip={trip.trip.id} onclick={() => onRoute(trip.route.id, trip.trip.id)}>
            <span>{busStopTimeLabel(trip.startTime)}</span>
            <span>{busStopTimeLabel(trip.endTime)}</span>
            <span class="flex min-w-0 items-center justify-end gap-1 text-right text-xs wrap-anywhere @max-[15rem]/bus:justify-between">
              <span>
                {tripPath(trip.route)}
                {#if trip.trip.serviceInfo?.via}<span class="block">{trip.trip.serviceInfo.via}</span>{/if}
                {#if boardingStops.length > 1}<span class="block">{busBoardingName(thumbnails, trip, translated)}</span>{/if}
              </span>
              <ChevronRightIcon class="shrink-0" />
            </span>
          </Button>
        </li>
      {/each}
    </ul>
    {#if visible.laterCount}
      <Button variant="ghost" class="min-h-11 w-full min-w-0 whitespace-normal text-primary-text" data-bus-later
        aria-expanded={later} onclick={() => later = !later}>
        {later ? busCopy.board.hideLater : formatMessage(busCopy.board.showLater, { count: visible.laterCount })}
      </Button>
    {/if}
    <h3 class="mt-3 text-base font-semibold">{busCopy.board.passingRoutes}</h3>
    <div class="grid gap-1.5">
      {#each routes as { route } (route.id)}
        <BusRouteLink {route} highlighted={[origin.id, destination.id]} onRoute={() => onRoute(route.id)} />
      {/each}
    </div>
  {/if}
</section>
