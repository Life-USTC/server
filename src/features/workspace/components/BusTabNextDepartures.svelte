<script lang="ts">
import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import Table from "#lib/components/ui/table/table.svelte";
import BusRouteDescription from "@/features/bus/components/BusRouteDescription.svelte";
import type {
  BusNextDeparture,
  BusNextDeparturesResult,
} from "@/features/bus/lib/bus-types";
import {
  busServiceLabel,
  groupBusDepartures,
} from "@/features/workspace/lib/bus";
import {
  readCalendar,
  readOriginDepartures,
} from "@/features/workspace/lib/bus-origin-departures";
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";
import { shanghaiDayjs } from "@/lib/time/shanghai-dayjs";
import { nextShanghaiMidnightMs } from "@/lib/time/shanghai-format";

let {
  suspended,
  todayBus,
  busCopy,
  originCampusId,
  destinationCampusId,
  hasRoutes,
}: {
  busCopy: WorkspaceBusCopy;
  originCampusId: number;
  destinationCampusId: number | null;
  todayBus: WorkspaceBusData | null | undefined;
  hasRoutes: boolean;
  suspended: boolean;
} = $props();

type NextDeparturesResponse = Pick<
  BusNextDeparturesResult,
  "service" | "nextService" | "departures"
> & {
  nextDeparture: BusNextDeparture | null;
};

let result = $state.raw<NextDeparturesResponse | null>();
let pending = $state(true);
let attempt = $state(0);

const journey = $derived({ originCampusId, destinationCampusId, attempt });

$effect(() => {
  const { originCampusId: origin, destinationCampusId: destination } = journey;
  let timetable = destination === null ? todayBus : undefined;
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
    let next: NextDeparturesResponse | null;
    try {
      if (destination === null) {
        const serviceDate = shanghaiDayjs(atTime).format("YYYY-MM-DD");
        // The parent owns the initial read after midnight. Retry only a failed read.
        if (
          timetable === undefined ||
          (timetable?.service && timetable.service.date !== serviceDate)
        )
          return;
        timetable ??= await readCalendar({ serviceDate }, signal);
        next = await readOriginDepartures(timetable, origin, atTime, signal);
      } else {
        const params = new URLSearchParams({
          originCampusId: String(origin),
          destinationCampusId: String(destination),
          atTime: atTime.toISOString(),
          limit: "3",
        });
        const response = await fetch(
          `/api/catalog/bus/calendar/next?${params}`,
          {
            signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
          },
        );
        if (!response.ok) throw new Error("Shuttle lookup failed");
        next = await response.json();
      }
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

const nextDeparture = $derived(result?.nextDeparture);
const service = $derived(result?.nextService ?? result?.service);
const originOnly = $derived(destinationCampusId === null);
const timeColumnWidth = $derived(originOnly ? "w-[22%]" : "w-[26%]");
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
</script>

<section aria-label={busCopy.nextDeparture} aria-busy={pending} class="@container/trips grid min-w-0 gap-3">
  {#if result?.service?.status === "unpublished"}
    <p role="status" class="text-sm">{busCopy.service.todayUnknown}</p>
  {:else if suspended}
    <p role="status" class="text-sm">{busCopy.service.todayOff}</p>
  {/if}
  {#if nextDeparture && nextDeparture.departureAtMs !== null}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <CalendarDaysIcon class="size-4" aria-hidden="true" />
      <span class="tabular-nums">{nextDeparture.serviceDate}</span>
      <span>{busServiceLabel(busCopy, service, nextDeparture.dayType)}</span>
    </div>
    <Table containerLabel={busCopy.upcomingView} class="min-w-[14rem] table-fixed text-left tabular-nums @max-[20rem]/trips:[--table-cell-inset:0.375rem]">
      <thead>
        <tr>
          <th scope="col">{busCopy.line}</th>
          <th scope="col" class={timeColumnWidth}>{busCopy.leaves}</th>
          <th scope="col" class={timeColumnWidth}>{busCopy.arrives}</th>
        </tr>
      </thead>
      {#each groupBusDepartures(trips) as group (group.trips[0].tripId)}
        <tbody class="border-b last:border-0">
          {#each group.trips as trip, index (trip.tripId)}
            {@const first = trip.tripId === nextDeparture.tripId}
            <tr class={first ? "bg-accent/40 hover:bg-accent/60" : ""}>
              {#if index === 0}
                <th scope="rowgroup" rowspan={group.trips.length} class="whitespace-normal break-keep wrap-anywhere py-2 text-balance">
                  <BusRouteDescription
                    description={trip.route.descriptionPrimary}
                    origin={trip.originCampus?.namePrimary}
                    destination={trip.destinationCampus?.namePrimary}
                    showTerminal={originOnly}
                  />
                </th>
              {/if}
              <td>
                {#if first}
                  <time datetime={new Date(nextDeparture.departureAtMs).toISOString()} class="font-semibold text-primary-text">
                    {timeLabel(trip.departureTime, trip.departureEstimated)}
                  </time>
                {:else}
                  {timeLabel(trip.departureTime, trip.departureEstimated)}
                {/if}
              </td>
              <td class:font-medium={first}>
                {timeLabel(trip.arrivalTime, trip.arrivalEstimated)}
              </td>
            </tr>
          {/each}
        </tbody>
      {/each}
    </Table>
  {:else if pending}
    <Skeleton class="h-10 w-40" />
  {:else if result === null}
    <div class="flex flex-wrap items-center gap-2" role="status">
      <p class="text-muted-foreground text-sm">{busCopy.loadFailed}</p>
      <Button variant="outline" onclick={() => attempt++}>{busCopy.retry}</Button>
    </div>
  {:else if !hasRoutes && result?.service?.status !== "unpublished" && !suspended}
    <p role="status">{busCopy.noDirect}</p>
  {:else if result?.service?.status !== "unpublished" && !suspended}
    <p class="font-medium text-sm">{busCopy.noUpcomingService}</p>
  {/if}

</section>
