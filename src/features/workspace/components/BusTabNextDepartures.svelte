<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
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
    <p class="text-sm text-muted-foreground">
      {nextDeparture.serviceDate} · {busCopy.dayType[nextDeparture.dayType]} · {busCopy.serviceTimeZone}
    </p>
    <table class="w-full table-fixed text-left tabular-nums">
      <thead class="text-sm text-muted-foreground">
        <tr>
          <th class="w-[36%] pb-2 font-normal">{busCopy.leaves}</th>
          <th class="w-[34%] pb-2 font-normal">{busCopy.arrives}</th>
          <th class="pb-2 font-normal">{busCopy.passThrough}</th>
        </tr>
      </thead>
      <tbody class="divide-y">
        {#each trips as trip, index (trip.tripId)}
          <tr>
            <td class="py-4">
              {#if index === 0}
                <time datetime={new Date(nextDeparture.departureAtMs).toISOString()} class="font-semibold text-primary-text text-xl tracking-tight @min-[20rem]/trips:text-3xl @min-[32rem]/trips:text-4xl">
                  {timeLabel(trip.departureTime, trip.departureEstimated)}
                </time>
              {:else}
                <span class="font-medium text-lg">{timeLabel(trip.departureTime, trip.departureEstimated)}</span>
              {/if}
            </td>
            <td class={index ? "text-lg" : "text-xl font-medium @min-[20rem]/trips:text-2xl"}>
              {timeLabel(trip.arrivalTime, trip.arrivalEstimated)}
            </td>
            <td class="text-sm text-muted-foreground wrap-anywhere">{intermediateStops(trip)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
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
    <p class="font-medium text-lg">{busCopy.noUpcomingService}</p>
  {/if}

</section>
