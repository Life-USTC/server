<script lang="ts">
import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import type {
  BusNextDeparture,
  BusNextDeparturesResult,
  BusRouteSummary,
} from "@/features/bus/lib/bus-types";
import type { WorkspaceBusCopy } from "@/features/workspace/lib/bus-tab-types";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

let {
  busCopy,
  originCampusId,
  destinationCampusId,
  routes,
}: {
  busCopy: WorkspaceBusCopy;
  originCampusId: number;
  destinationCampusId: number;
  routes: BusRouteSummary[];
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
const trips = $derived(
  nextDeparture
    ? [
        nextDeparture,
        ...(
          result?.departures.filter(
            (trip) => trip.tripId !== nextDeparture.tripId,
          ) ?? []
        ).slice(0, 2),
      ]
    : [],
);

function intermediateStops(trip: BusNextDeparture) {
  const stops = routes.find((route) => route.id === trip.routeId)?.stops;
  // A future service date may use a different timetable version.
  if (!stops) return "—";
  const from = stops.findIndex((stop) => stop.campus.id === originCampusId);
  const to = stops.findIndex(
    (stop, i) => i > from && stop.campus.id === destinationCampusId,
  );
  if (from < 0 || to < 0) return "—";
  return (
    stops
      .slice(from + 1, to)
      .map((stop) => stop.campus.namePrimary)
      .join(" · ") || busCopy.directTrip
  );
}
</script>

<section aria-label={busCopy.nextDeparture} aria-busy={pending} class="@container/trips grid min-w-0 gap-3">
  {#if nextDeparture && nextDeparture.departureAtMs !== null}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <CalendarDaysIcon class="size-4" aria-hidden="true" />
      <span class="tabular-nums">{nextDeparture.serviceDate}</span>
      <span>{busCopy.dayType[nextDeparture.dayType]}</span>
      <span class="ml-auto text-xs">{busCopy.serviceTimeZone}</span>
    </div>
    <Table containerLabel={busCopy.upcomingView} class="min-w-[14rem] table-fixed text-left tabular-nums @max-[20rem]/trips:[--table-cell-inset:0.375rem]">
      <thead>
        <tr>
          <th scope="col" class="w-[36%]">{busCopy.leaves}</th>
          <th scope="col" class="w-[34%]">{busCopy.arrives}</th>
          <th scope="col" class="whitespace-normal wrap-anywhere">{busCopy.passThrough}</th>
        </tr>
      </thead>
      <tbody>
        {#each trips as trip, index (trip.tripId)}
          <tr class={index === 0 ? "bg-accent/40 hover:bg-accent/60" : ""}>
            <td class={index === 0 ? "h-16" : ""}>
              {#if index === 0}
                <time datetime={new Date(nextDeparture.departureAtMs).toISOString()} class="font-semibold text-primary-text text-lg tracking-tight @min-[20rem]/trips:text-2xl @min-[32rem]/trips:text-3xl">
                  {timeLabel(trip.departureTime, trip.departureEstimated)}
                </time>
              {:else}
                <span class="font-medium text-base">{timeLabel(trip.departureTime, trip.departureEstimated)}</span>
              {/if}
            </td>
            <td class={index ? "text-base" : "text-lg font-medium @min-[20rem]/trips:text-xl"}>
              {timeLabel(trip.arrivalTime, trip.arrivalEstimated)}
            </td>
            <td class="text-sm text-muted-foreground wrap-anywhere">{intermediateStops(trip)}</td>
          </tr>
        {/each}
      </tbody>
    </Table>
    {#if trips.some(hasEstimate)}
      <p class="text-muted-foreground text-xs">{busCopy.planner.estimatedHint}</p>
    {/if}
  {:else if pending}
    <Skeleton class="h-10 w-40" />
  {:else if result === null}
    <div class="flex flex-wrap items-center gap-2" role="status">
      <p class="text-muted-foreground text-sm">{busCopy.loadFailed}</p>
      <Button variant="outline" onclick={() => attempt++}>{busCopy.retry}</Button>
    </div>
  {:else if !routes.length}
    <p role="status">{busCopy.noDirect}</p>
  {:else}
    <p class="font-medium text-base">{busCopy.noUpcomingService}</p>
  {/if}

</section>
