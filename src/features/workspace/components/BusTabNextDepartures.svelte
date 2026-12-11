<script lang="ts">
import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
import { onMount } from "svelte";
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

export let busCopy: WorkspaceBusCopy;
export let compact: boolean;
export let originCampusId: number;
export let destinationCampusId: number;
export let reverseBusStops: () => void;

type NextDeparturesResponse = BusNextDeparturesResult & {
  nextDeparture: BusNextDeparture | null;
};

let mounted = false;
let pending = true;
let failed = false;
let controller: AbortController | undefined;
let result: NextDeparturesResponse | null = null;
let lastQuery: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

async function loadNextDepartures(origin: number, destination: number) {
  const query = `${origin}:${destination}`;
  const atTime = new Date();
  const nowMs = atTime.getTime();
  clearTimeout(timer);
  controller?.abort();
  const request = new AbortController();
  controller = request;
  failed = false;
  pending = true;
  if (
    query !== lastQuery ||
    (result?.nextDeparture?.departureAtMs ?? Infinity) < nowMs
  ) {
    result = null;
  }
  lastQuery = query;

  const params = new URLSearchParams({
    originCampusId: String(origin),
    destinationCampusId: String(destination),
    atTime: atTime.toISOString(),
    limit: "3",
  });

  try {
    const response = await fetch(`/api/catalog/bus/next?${params}`, {
      signal: request.signal,
    });
    if (!response.ok) throw new Error("Shuttle lookup failed");
    const next = (await response.json()) as NextDeparturesResponse;
    if (request.signal.aborted) return;

    result = next;
  } catch {
    if (!request.signal.aborted) {
      failed = true;
      result = null;
    }
  } finally {
    if (!request.signal.aborted) {
      pending = false;
      const expiresAt = Math.min(
        Date.now() + 5 * 60_000,
        nextShanghaiMidnightMs(atTime),
        (result?.nextDeparture?.departureAtMs ?? Infinity) + 1,
      );
      timer = setTimeout(
        () => void loadNextDepartures(origin, destination),
        expiresAt - Date.now(),
      );
    }
  }
}

function timeLabel(time: string | null, estimated: boolean) {
  return time == null ? "—" : estimated ? `~${time}` : time;
}

onMount(() => {
  mounted = true;
  return () => {
    clearTimeout(timer);
    controller?.abort();
  };
});

$: if (mounted) void loadNextDepartures(originCampusId, destinationCampusId);
$: nextDeparture = result?.nextDeparture;
$: following =
  result?.departures.filter((trip) => trip.tripId !== nextDeparture?.tripId) ??
  [];
</script>

<section aria-label={busCopy.nextDeparture} aria-busy={pending} class="grid min-w-0 gap-3">
  <p class="text-muted-foreground text-sm">{busCopy.nextDeparture}</p>
  {#if nextDeparture && nextDeparture.departureAtMs !== null}
    <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 lg:justify-start lg:gap-x-8">
      <div class="grid gap-1">
        <p class="text-muted-foreground text-sm">
          {nextDeparture.serviceDate} · {busCopy.dayType[nextDeparture.dayType]} · {busCopy.serviceTimeZone}
        </p>
        <time datetime={new Date(nextDeparture.departureAtMs).toISOString()} class="font-medium font-mono text-4xl tabular-nums tracking-tight lg:text-3xl">
          {timeLabel(nextDeparture.departureTime, nextDeparture.departureEstimated)}
        </time>
      </div>
      <div class="grid text-right text-muted-foreground text-xs lg:text-left">
        <span>{busCopy.arriveAt}</span>
        <span class="font-mono text-sm tabular-nums">
          {timeLabel(nextDeparture.arrivalTime, nextDeparture.arrivalEstimated)}
        </span>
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
    {#if compact && following.length > 0}
      <div class="grid gap-2 lg:hidden">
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
  {:else if pending}
    <Skeleton class="h-10 w-40" />
  {:else if failed}
    <div class="flex flex-wrap items-center gap-2" role="status">
      <p class="text-muted-foreground text-sm">{busCopy.loadFailed}</p>
      <Button variant="outline" onclick={() => void loadNextDepartures(originCampusId, destinationCampusId)}>{busCopy.retry}</Button>
    </div>
  {:else}
    <p class="font-medium text-lg">{busCopy.noUpcomingService}</p>
  {/if}

  {#if compact}
    <div class="flex flex-wrap justify-end gap-2 lg:hidden">
      <Button icon={ArrowLeftRightIcon} variant="outline" onclick={reverseBusStops}>
        {busCopy.planner.reverse}
      </Button>
      <Button href="/catalog/bus/map" variant="ghost">
        {busCopy.transitMap}
      </Button>
    </div>
  {/if}
</section>
