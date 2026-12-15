<script lang="ts">
import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
import { Button } from "#lib/components/ui/button/index.js";
import * as Item from "#lib/components/ui/item/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import BusRouteDescription from "@/features/bus/components/BusRouteDescription.svelte";
import type {
  BusNextDeparture,
  BusNextDeparturesResult,
} from "@/features/bus/lib/bus-types";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

let {
  ref = $bindable(),
  busCopy,
  originCampusId,
  destinationCampusId,
  reverseBusStops,
}: {
  ref?: HTMLElement;
  busCopy: WorkspaceBusCopy;
  originCampusId: number;
  destinationCampusId: number;
  reverseBusStops: () => void;
} = $props();

type NextDeparturesResponse = BusNextDeparturesResult & {
  nextDeparture: BusNextDeparture | null;
};

let result = $state.raw<NextDeparturesResponse | null>();
let pending = $state(true);
let attempt = $state(0);

const journey = $derived({ originCampusId, destinationCampusId, attempt });

$effect(() => {
  const { originCampusId: origin, destinationCampusId: destination } = journey;
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;

  async function refresh(previous?: NextDeparturesResponse | null) {
    const atTime = new Date();
    pending = true;
    // Keep a current clock visible during a background refresh, but never
    // display a departure from a different journey or one that already left.
    if (
      !previous ||
      (previous.nextDeparture?.departureAtMs ?? Infinity) < atTime.getTime()
    ) {
      result = undefined;
    }
    const params = new URLSearchParams({
      originCampusId: String(origin),
      destinationCampusId: String(destination),
      atTime: atTime.toISOString(),
      limit: "3",
    });
    let next: NextDeparturesResponse | null;
    try {
      const response = await fetch(`/api/catalog/bus/next?${params}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!response.ok) throw new Error("Shuttle lookup failed");
      next = await response.json();
    } catch {
      next = null;
    }
    if (signal.aborted) return;

    pending = false;
    result = next;
    const expiresAt = Math.min(
      Date.now() + 5 * 60_000,
      nextShanghaiMidnightMs(atTime),
      (next?.nextDeparture?.departureAtMs ?? Infinity) + 1,
    );
    timer = setTimeout(() => void refresh(next), expiresAt - Date.now());
  }

  void refresh();
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
});

function timeLabel(time: string | null, estimated: boolean) {
  return time == null ? "—" : estimated ? `~${time}` : time;
}

function hasEstimate(trip: BusNextDeparture) {
  return trip.departureEstimated || trip.arrivalEstimated;
}

const nextDeparture = $derived(result?.nextDeparture);
const following = $derived(
  result?.departures.filter((trip) => trip.tripId !== nextDeparture?.tripId) ??
    [],
);
</script>

<section bind:this={ref} tabindex="-1" aria-label={busCopy.nextDeparture} aria-busy={pending} class="grid min-w-0 scroll-mt-16 gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
  <p class="text-muted-foreground text-sm sm:col-span-full">{busCopy.nextDeparture}</p>
  {#if nextDeparture && nextDeparture.departureAtMs !== null}
    <div class="flex min-w-0 flex-wrap items-center gap-x-9 gap-y-3">
      <div class="grid gap-1">
        <p class="text-muted-foreground text-sm">
          {nextDeparture.serviceDate} · {busCopy.dayType[nextDeparture.dayType]} · {busCopy.serviceTimeZone}
        </p>
        <div class="flex flex-wrap items-end justify-start gap-x-8 gap-y-2">
          <time datetime={new Date(nextDeparture.departureAtMs).toISOString()} class="font-medium font-mono text-4xl tabular-nums tracking-tight lg:text-3xl">
            {timeLabel(nextDeparture.departureTime, nextDeparture.departureEstimated)}
          </time>
          <div class="grid text-muted-foreground text-xs">
            <span>{busCopy.arriveAt}</span>
            <span class="font-mono text-base tabular-nums">
              {timeLabel(nextDeparture.arrivalTime, nextDeparture.arrivalEstimated)}
            </span>
          </div>
        </div>
      </div>
      <div class="grid gap-1">
        <p class="min-w-0 font-medium">
          <BusRouteDescription description={nextDeparture.route.descriptionPrimary} />
        </p>
        <p class="text-muted-foreground text-sm">
          {nextDeparture.originCampus?.namePrimary} → {nextDeparture.destinationCampus?.namePrimary}
        </p>
      </div>
    </div>
    {#if following.length > 0}
      <div class="grid gap-2 sm:col-span-full sm:row-start-3 lg:hidden">
        <p class="font-medium text-sm">{busCopy.upcomingTrips}</p>
        <Item.Group class="grid gap-2 sm:grid-cols-2">
          {#each following as trip (trip.tripId)}
            <Item.Root size="sm" variant="outline">
              <Item.Content>
                <Item.Title class="font-mono text-base tabular-nums">
                  {timeLabel(trip.departureTime, trip.departureEstimated)} → {timeLabel(trip.arrivalTime, trip.arrivalEstimated)}
                </Item.Title>
                <Item.Description class="min-w-0">
                  <BusRouteDescription description={trip.route.descriptionPrimary} />
                </Item.Description>
              </Item.Content>
            </Item.Root>
          {/each}
        </Item.Group>
      </div>
    {/if}
    {#if hasEstimate(nextDeparture) || following.some(hasEstimate)}
      <p class="text-muted-foreground text-xs sm:col-span-full {hasEstimate(nextDeparture) ? '' : 'lg:hidden'}">
        {busCopy.planner.estimatedHint}
      </p>
    {/if}
  {:else if pending}
    <Skeleton class="h-10 w-40" />
  {:else if result === null}
    <div class="flex flex-wrap items-center gap-2" role="status">
      <p class="text-muted-foreground text-sm">{busCopy.loadFailed}</p>
      <Button variant="outline" onclick={() => attempt++}>{busCopy.retry}</Button>
    </div>
  {:else}
    <p class="font-medium text-lg">{busCopy.noUpcomingService}</p>
  {/if}

  <div class="flex flex-wrap items-center gap-2 sm:col-start-2 sm:row-start-2">
    <Button class="min-h-11 md:min-h-11" icon={ArrowLeftRightIcon} variant="outline" onclick={reverseBusStops}>
      {busCopy.planner.reverse}
    </Button>
    <Button href="/catalog/bus/map" class="min-h-11 md:min-h-11" variant="ghost">
      {busCopy.transitMap}
    </Button>
  </div>
</section>
