<script lang="ts">
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import StarIcon from "@lucide/svelte/icons/star";
import TrainFrontIcon from "@lucide/svelte/icons/train-front";
import { tick } from "svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { Skeleton } from "#lib/components/ui/skeleton/index.js";
import { busJourney } from "@/features/bus/lib/bus-client-selection";
import { readBusJourney } from "@/features/bus/lib/bus-journey-url";
import type { BusUserPreferenceSummary } from "@/features/bus/lib/bus-types";
import { savedOrigins, saveOrigins } from "@/features/bus/lib/saved-origins";
import PlaceThumbnail from "@/features/campus-map/PlaceThumbnail.svelte";
import type { FeederRoute } from "@/features/campus-map/server/feeder-routes";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import { formatMessage } from "@/shared/lib/format-message";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import {
  busBoardingName,
  busBoardingPoint,
  busRoutePath,
  busStopTimeLabel,
  busTrips,
  compareBusTrips,
  findBusDeparture,
} from "../lib/bus";
import { createBusPreferenceSave } from "../lib/bus-preferences.svelte";
import type { WorkspaceBusCopy, WorkspaceBusData } from "../lib/bus-tab-types";
import BusCampusPicker from "./BusCampusPicker.svelte";
import BusFeederRoute from "./BusFeederRoute.svelte";
import BusJourneyDetails from "./BusJourneyDetails.svelte";
import BusRouteLink from "./BusRouteLink.svelte";
import BusRouteTimetable from "./BusRouteTimetable.svelte";

interface Props {
  schedule: WorkspaceBusData | null | undefined;
  initialSchedule: WorkspaceBusData | null;
  feederRoutes: FeederRoute[];
  serviceDate: string;
  today: string;
  now: Date;
  translated: boolean;
  thumbnails: ShuttleThumbnails;
  busCopy: WorkspaceBusCopy;
  savedPreference: BusUserPreferenceSummary | null | undefined;
  viewer: string | null | undefined;
  onRetry: () => void;
}

let {
  schedule,
  initialSchedule,
  feederRoutes,
  serviceDate,
  today,
  now,
  translated,
  thumbnails,
  busCopy,
  savedPreference,
  viewer,
  onRetry,
}: Props = $props();

const destinationRow =
  "grid h-auto grid-cols-[minmax(0,1fr)_3.25rem_3.5rem_.875rem] items-center gap-1.5 tabular-nums [&>span:not(:first-child)]:text-end @max-[15rem]/bus:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_.875rem] @max-[15rem]/bus:[&>:first-child]:col-span-3 @max-[15rem]/bus:[&>span:not(:first-child)]:text-start @min-[736px]/bus:grid-cols-[minmax(0,1fr)_3.625rem_4rem_.875rem] @min-[736px]/bus:gap-2";
let favoriteOrigins = $derived(savedOrigins(viewer));
function toggleOrigin(id: number) {
  if (viewer === undefined) return;
  const next = favoriteOrigins.includes(id)
    ? favoriteOrigins.filter((value) => value !== id)
    : [...favoriteOrigins, id];
  storageFailed = !saveOrigins(viewer, next);
  if (!storageFailed) favoriteOrigins = next;
}

const recentKey = "life-ustc:recent-bus-route:v1";
let recent = $state.raw<BusUserPreferenceSummary>();
let storageFailed = $state(false);
const preference = createBusPreferenceSave(
  () => (savedPreference && viewer ? viewer : undefined),
  () => busCopy.preferences.saved,
);
const preferred = $derived(preference.saved ?? savedPreference ?? recent);
const canSave = $derived(viewer === null || Boolean(viewer && savedPreference));

$effect(() => {
  if (viewer !== null) return;
  try {
    const value = JSON.parse(getLocalStorageItem(recentKey) ?? "null");
    if (
      Number.isSafeInteger(value?.startCampusId) &&
      Number.isSafeInteger(value?.endCampusId)
    ) {
      recent = {
        preferredOriginCampusId: value.startCampusId,
        preferredDestinationCampusId: value.endCampusId,
        showDepartedTrips: false,
      };
    }
  } catch {
    removeLocalStorageItem(recentKey);
  }
});

const params = $derived((page.shallow?.url ?? page.url).searchParams);
function idParam(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
const pair = $derived(readBusJourney(params));
const directory = $derived(params.get("view") === "routes");
const picker = $derived(params.get("view") === "origins");
const routeId = $derived(idParam(params.get("route")));
const selectedFeeder = $derived(
  feederRoutes.find(({ id }) => id === params.get("route")),
);
const boarding = $derived(params.get("boarding"));
const selectedTrip = $derived(idParam(params.get("trip")));
const data = $derived(schedule ?? initialSchedule);
function knownJourney(from?: number | null, to?: number | null) {
  return (
    (data && busJourney(data, from, to, "release")) ||
    (initialSchedule && busJourney(initialSchedule, from, to, "release"))
  );
}

const linked = $derived(pair && knownJourney(pair.from, pair.to));
const usual = $derived(
  knownJourney(
    preferred?.preferredOriginCampusId,
    preferred?.preferredDestinationCampusId,
  ),
);
const pickedOrigin = $derived(idParam(params.get("from")));
const validOrigin = $derived(
  data?.campuses.some(({ id }) => id === pickedOrigin) ||
    initialSchedule?.campuses.some(({ id }) => id === pickedOrigin),
);
const selection = $derived.by(() => {
  if (directory || picker) return null;
  if (linked) return linked;
  if (usual && params.has("to")) return usual;
  return validOrigin
    ? { startCampusId: pickedOrigin, endCampusId: null }
    : usual;
});
const originId = $derived(selection?.startCampusId ?? null);
const destinationId = $derived(selection?.endCampusId ?? null);
const originFeeders = $derived(
  feederRoutes.filter(
    ({ origins }) => originId !== null && origins.includes(originId),
  ),
);
const origin = $derived(
  data?.campuses.find(({ id }) => id === originId) ??
    initialSchedule?.campuses.find(({ id }) => id === originId),
);
const destination = $derived(
  data?.campuses.find(({ id }) => id === destinationId) ??
    initialSchedule?.campuses.find(({ id }) => id === destinationId),
);
const live = $derived(serviceDate === today);
const activeRoutes = $derived.by(() => {
  const ids = new Set(schedule?.trips.map(({ routeId }) => routeId));
  return (
    schedule?.routes.filter(
      ({ id, stops }) => ids.has(id) && stops.length > 1,
    ) ?? []
  );
});
const origins = $derived.by(() => {
  const ids = new Set(
    activeRoutes.flatMap(({ stops }) =>
      stops.slice(0, -1).map(({ campus }) => campus.id),
    ),
  );
  return schedule?.campuses.filter(({ id }) => ids.has(id)) ?? [];
});
const originRoutes = $derived(
  activeRoutes.filter(({ stops }) =>
    stops.slice(0, -1).some(({ campus }) => campus.id === originId),
  ),
);
const destinations = $derived.by(() => {
  if (!origin || !schedule) return [];
  const ids = new Set(
    originRoutes.flatMap(({ stops }) =>
      stops
        .slice(stops.findIndex(({ campus }) => campus.id === origin.id) + 1)
        .map(({ campus }) => campus.id),
    ),
  );
  return schedule.campuses
    .filter(({ id }) => ids.has(id))
    .map((campus) => {
      const routes = busTrips(
        schedule,
        originRoutes,
        origin.id,
        campus.id,
        live ? now : null,
      );
      const trips = routes
        .flatMap(({ allTrips }) => allTrips)
        .sort(compareBusTrips);
      return { campus, routes, trips, next: findBusDeparture(trips, live) };
    })
    .sort((a, b) => compareBusTrips(a.next, b.next));
});
const current = $derived(
  destinations.find(({ campus }) => campus.id === destinationId),
);
const desktopDefault = $derived(
  destinationId === null ? destinations[0] : undefined,
);
const journeyPanels = $derived.by(() => {
  const item = current ?? desktopDefault;
  return origin && item ? [{ ...item, start: origin }] : [];
});
const fullRoute = $derived(activeRoutes.find(({ id }) => id === routeId));
const timetable = $derived.by(() => {
  if (!schedule || !fullRoute) return undefined;
  const boarding =
    fullRoute.stops.slice(0, -1).find(({ campus }) => campus.id === originId) ??
    fullRoute.stops[0];
  return busTrips(
    schedule,
    [fullRoute],
    boarding.campus.id,
    null,
    live ? now : null,
  )[0];
});
const originTrips = $derived(
  schedule && origin
    ? busTrips(
        schedule,
        originRoutes,
        origin.id,
        null,
        live ? now : null,
      ).flatMap(({ allTrips }) => allTrips)
    : [],
);
const originPreview = $derived(
  originTrips[0] && origin
    ? busBoardingPoint(
        thumbnails,
        originTrips[0].route,
        origin.id,
        originTrips[0].trip.serviceInfo?.sourceUrl,
      )
    : null,
);
const originPoints = $derived([
  ...new Set(
    originTrips.map((trip) => busBoardingName(thumbnails, trip, translated)),
  ),
]);

let board = $state<HTMLDivElement>();
let previousView: string | undefined;
const viewKey = $derived(
  [
    directory,
    picker,
    routeId,
    selectedFeeder?.id,
    originId,
    destinationId,
  ].join(":"),
);
$effect(() => {
  const view = viewKey;
  const root = board;
  const isUpdate = previousView !== undefined && previousView !== view;
  previousView = view;
  if (!isUpdate || !root) return;
  void tick().then(() => {
    const target = root.querySelector<HTMLElement>(
      routeId || selectedFeeder
        ? '[data-bus-focus="route"]'
        : directory
          ? '[data-bus-focus="directory"]'
          : !originId || picker
            ? "[data-bus-origin]"
            : destinationId
              ? '[data-bus-focus="journey"]'
              : "[data-bus-origin-switch]",
    );
    target?.focus({ preventScroll: true });
    if (target) target.scrollIntoView({ block: "nearest" });
  });
});

type Target = {
  from?: number | null;
  to?: number | null;
  view?: "origins" | "routes";
  route?: number | string;
  boarding?: string;
  trip?: number;
};

function open(target: Target) {
  const url = new URL((page.shallow?.url ?? page.url).href);
  for (const key of ["from", "to", "view", "route", "trip", "boarding"]) {
    url.searchParams.delete(key);
  }
  for (const [key, value] of Object.entries(target)) {
    if (value != null) url.searchParams.set(key, String(value));
  }
  storageFailed = false;
  if (url.href !== (page.shallow?.url ?? page.url).href) {
    void goto(url, { shallow: true, state: page.state, reset: false });
  }
}

function openRoute(id: number, trip?: number, to = destinationId) {
  open(
    directory
      ? { view: "routes", route: id, trip }
      : { from: originId, to, route: id, trip },
  );
}

function openFeeder(route: FeederRoute, boarding?: string) {
  open(
    directory
      ? { view: "routes", route: route.id, boarding }
      : boarding === route.transfer
        ? { view: "origins", route: route.id, boarding }
        : { from: originId, to: destinationId, route: route.id, boarding },
  );
}

function saveJourney(from: number, to: number) {
  if (savedPreference && viewer) {
    preference.save({
      preferredOriginCampusId: from,
      preferredDestinationCampusId: to,
      showDepartedTrips:
        preference.pending?.showDepartedTrips ??
        preferred?.showDepartedTrips ??
        false,
    });
  } else if (viewer === null) {
    const value = JSON.stringify({ startCampusId: from, endCampusId: to });
    setLocalStorageItem(recentKey, value);
    storageFailed = getLocalStorageItem(recentKey) !== value;
    if (!storageFailed) {
      recent = {
        preferredOriginCampusId: from,
        preferredDestinationCampusId: to,
        showDepartedTrips: false,
      };
    }
  }
}
</script>

{#snippet saveButton(from: number, to: number)}
  {#if canSave}
    {@const saved = preferred?.preferredOriginCampusId === from && preferred?.preferredDestinationCampusId === to}
    {@const label = saved ? busCopy.defaultJourney : busCopy.saveJourney}
    <Button variant="ghost" size="icon" class="size-11 shrink-0" data-bus-save aria-label={label}
      title={label} aria-pressed={saved} disabled={saved || preference.status === "session-changed"} onclick={() => saveJourney(from, to)}>
      <StarIcon class={saved ? "fill-current text-primary-text" : ""} />
    </Button>
  {/if}
{/snippet}

{#snippet routePanel(item: NonNullable<typeof timetable>, label: string, onBack: () => void)}
  {#key `${serviceDate}:${item.route.id}:${selectedTrip}`}
    <BusRouteTimetable {item} {selectedTrip} {live} includeDeparted={preferred?.showDepartedTrips ?? false}
      backLabel={label} {busCopy} {thumbnails} {translated} {onBack} />
  {/key}
{/snippet}

{#snippet feederLink(route: FeederRoute)}
  <Button variant="ghost" size="block" class="h-auto min-h-11 min-w-0 justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2 text-left font-normal whitespace-normal hover:bg-primary/10"
    data-bus-route={route.id} onclick={() => openFeeder(route)}>
    <span class="wrap-anywhere">{translated ? route.titleEn : route.title}</span>
    <span class="shrink-0 text-xs text-muted-foreground">{route.hours}</span>
    <ChevronRightIcon class="shrink-0 text-primary-text" />
  </Button>
{/snippet}

<div bind:this={board} class="@container/bus grid min-w-0 gap-3">
  {#if storageFailed}<p role="status" class="text-sm text-destructive-text">{busCopy.storageFailed}</p>{/if}
  {#if preference.status === "saving"}
    <p role="status" class="text-sm text-muted-foreground">{busCopy.preferences.saving}</p>
  {:else if preference.status === "failed" || preference.status === "session-changed"}
    <Alert.Root variant="destructive" class="flex flex-wrap items-center gap-x-4 gap-y-2">
      {#if preference.status === "session-changed"}
        <Alert.Description>{busCopy.preferences.sessionChanged}</Alert.Description>
        <Button variant="outline" onclick={() => window.location.reload()}>{busCopy.retry}</Button>
      {:else}
        <Alert.Description>{busCopy.preferences.saveFailed}</Alert.Description>
        <Button variant="outline" onclick={() => void preference.retry()}>{busCopy.preferences.retry}</Button>
      {/if}
    </Alert.Root>
  {/if}
  {#if selectedFeeder}
    <BusFeederRoute route={selectedFeeder} {boarding} {translated}
      backLabel={directory ? busCopy.board.allRoutesBack : picker ? busCopy.board.chooseOrigin : origin ? formatMessage(busCopy.board.backToOrigin, { origin: origin.namePrimary }) : busCopy.board.chooseOrigin}
      onBack={() => open(directory ? { view: "routes" } : picker ? { view: "origins" } : { from: originId, to: destinationId })} />
  {:else if directory}
    {#if timetable}
      {#each [timetable] as item (item.route.id)}
        {@render routePanel(item, busCopy.board.allRoutesBack, () => open({ view: "routes" }))}
      {/each}
    {:else}
      <section aria-labelledby="bus-directory-title" data-bus-route-directory>
        <div class="flex flex-wrap items-center justify-between gap-x-2">
          <h2 id="bus-directory-title" tabindex="-1" data-bus-focus="directory" class="text-base font-semibold">{busCopy.board.allRoutes}</h2>
          <Button variant="ghost" class="min-h-11 min-w-0 max-w-full px-2 whitespace-normal text-primary-text" onclick={() => open({ view: "origins" })}>{busCopy.board.chooseOrigin}</Button>
        </div>
        <div class="mt-2 grid gap-2 @min-[736px]/bus:grid-cols-2">
          {#each activeRoutes as route (route.id)}
            <BusRouteLink {route} onRoute={() => openRoute(route.id)} />
          {/each}
          {#each feederRoutes as route (route.id)}
            {@render feederLink(route)}
          {/each}
        </div>
      </section>
    {/if}
  {:else if schedule === undefined}
    <div aria-label={busCopy.workspaceTitle} aria-busy="true"><Skeleton class="h-32 w-full" /></div>
  {:else if schedule === null}
    <EmptyState title={busCopy.loadFailed}>
      <Button variant="outline" onclick={onRetry}>{busCopy.retry}</Button>
      <Button variant="ghost" onclick={() => open({ view: "routes" })}>{busCopy.board.allRoutes}</Button>
    </EmptyState>
  {:else if schedule.service?.status === "suspended" || schedule.service?.status === "unpublished" || activeRoutes.length === 0}
    <EmptyState title={schedule.service?.status === "suspended" ? busCopy.service.suspended : busCopy.noTimetable}
      description={schedule.service?.status === "unpublished" ? busCopy.service.unpublished : undefined}>
      <Button variant="ghost" onclick={() => open({ view: "routes" })}>{busCopy.board.allRoutes}</Button>
    </EmptyState>
  {:else if origin}
    <div class="min-w-0 @min-[736px]/bus:grid @min-[736px]/bus:grid-cols-[minmax(15rem,39%)_minmax(0,1fr)] @min-[736px]/bus:gap-6">
      <section class="min-w-0 {destinationId || timetable ? 'hidden @min-[736px]/bus:block' : ''}" aria-label={busCopy.board.reachable}>
        <Button variant="ghost" size="block" data-bus-origin-switch class="h-auto w-full justify-start gap-2.5 rounded-xl border p-1.5 text-left whitespace-normal"
          onclick={() => open({ view: "origins" })}>
          {#if originPreview}
            <PlaceThumbnail site={originPreview.site} tile={originPreview.tile} class="h-[54px] w-[96px] shrink-0" zoom={0.43} />
          {/if}
          <span class="grid min-w-0 flex-1 py-1 wrap-anywhere">
            <span class="text-xs font-normal text-muted-foreground">{busCopy.board.origin}</span>
            <strong class="text-lg font-semibold">{origin.namePrimary}</strong>
            {#if originPoints.length === 1 && originPoints[0] !== origin.namePrimary}
              <span class="text-xs font-normal text-muted-foreground">{originPoints[0]}</span>
            {/if}
          </span>
          <ChevronDownIcon class="me-1 shrink-0 text-muted-foreground" />
        </Button>
        {#if viewer !== undefined}
          {@const pinned = favoriteOrigins.includes(origin.id)}
          <Button variant="ghost" size="sm" data-bus-campus-save={origin.id}
            class="mt-1 min-h-11 max-w-full whitespace-normal text-primary-text"
            aria-pressed={pinned} onclick={() => toggleOrigin(origin.id)}>
            <StarIcon class={pinned ? "fill-current" : ""} />
            {pinned ? busCopy.removeOrigin : busCopy.saveOrigin}
          </Button>
        {/if}
        {#if destinations.length}
          <div class="{destinationRow} px-2 pb-1.5 pt-4 text-xs wrap-anywhere text-muted-foreground">
            <span>{busCopy.board.reachable}</span><span>{live ? busCopy.board.nextTrip : busCopy.board.firstTrip}</span><span>{busCopy.arrives}</span>
          </div>
          <ul>
            {#each destinations as { campus, next } (campus.id)}
              {@const selected = !timetable && (current ?? desktopDefault)?.campus.id === campus.id}
              <li>
                <Button variant="ghost" size="block" aria-current={selected ? "true" : undefined} data-bus-destination={campus.id}
                  class="{destinationRow} min-h-14 w-full rounded-none border-b px-2 py-2.5 text-left whitespace-normal @min-[736px]/bus:aria-current:rounded-lg @min-[736px]/bus:aria-current:border-transparent @min-[736px]/bus:aria-current:bg-primary/10 @min-[736px]/bus:aria-current:text-primary-text"
                  onclick={() => open({ from: origin.id, to: campus.id })}>
                  <span class="min-w-0 wrap-anywhere">
                    <strong class="text-sm font-semibold">{campus.namePrimary}</strong>
                    {#if next}<small class="mt-0.5 block text-xs font-normal text-muted-foreground">{busRoutePath(next.route)}</small>{/if}
                  </span>
                  {#if next}
                    <span class="font-medium">{busStopTimeLabel(next.startTime)}</span>
                    <span class="font-medium">{busStopTimeLabel(next.endTime)}</span>
                  {:else}
                    <span class="col-span-2 text-xs font-normal text-muted-foreground">{live ? busCopy.board.noMoreTrips : "—"}</span>
                  {/if}
                  <ChevronRightIcon class="text-muted-foreground" />
                </Button>
              </li>
            {/each}
          </ul>
        {:else if !originFeeders.length}
          <p class="py-5 text-sm text-muted-foreground">{busCopy.noTimetable}</p>
        {/if}
        {#if originFeeders.length}
          <ul class="mt-2">
            {#each originFeeders as route (route.id)}
              <li>
                <Button variant="ghost" size="block" data-bus-destination={route.id}
                  class="{destinationRow} min-h-14 w-full rounded-none border-b px-2 py-2.5 text-left whitespace-normal"
                  onclick={() => openFeeder(route)}>
                  <span class="min-w-0 wrap-anywhere">
                    <strong class="text-sm font-semibold">{translated ? route.transferEn : route.id + "地铁站"}</strong>
                    <small class="mt-0.5 block text-xs font-normal text-muted-foreground">
                      {formatMessage(busCopy.board.boarding, {
                        stop: translated ? "Gaoxin South Gate" : route.stops[0].name,
                      })}
                    </small>
                  </span>
                  <span class="col-span-2 text-xs font-normal text-muted-foreground">{route.hours}</span>
                  <ChevronRightIcon class="text-muted-foreground" />
                </Button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
      <div class="min-w-0 {destinationId || timetable ? '' : 'hidden @min-[736px]/bus:block'} @min-[736px]/bus:border-s @min-[736px]/bus:ps-6">
        {#if timetable}
          {#each [timetable] as item (item.route.id)}
            {@render routePanel(item,
              destination ? formatMessage(busCopy.board.backToJourney, { origin: origin.namePrimary, destination: destination.namePrimary }) : formatMessage(busCopy.board.backToOrigin, { origin: origin.namePrimary }),
              () => open({ from: originId, to: destinationId }),
            )}
          {/each}
        {:else if journeyPanels.length}
          {#each journeyPanels as item (`${serviceDate}:${item.start.id}:${item.campus.id}`)}
            <BusJourneyDetails origin={item.start} destination={item.campus} routes={item.routes} trips={item.trips}
              nextTrip={item.next} {live} includeDeparted={preferred?.showDepartedTrips ?? false}
              {busCopy} {thumbnails} {translated}
              onBack={() => open({ from: item.start.id })} onRoute={(id, trip) => openRoute(id, trip, item.campus.id)}>
              {#snippet save()}
                <div class="flex min-w-0 flex-wrap items-center">
                  {#if knownJourney(item.campus.id, item.start.id)}
                    <Button variant="ghost" class="min-h-11 h-auto max-w-full whitespace-normal wrap-anywhere px-2 text-primary-text" onclick={() => open({ from: item.campus.id, to: item.start.id })}>{busCopy.returnJourney}</Button>
                  {/if}
                  {@render saveButton(item.start.id, item.campus.id)}
                </div>
              {/snippet}
            </BusJourneyDetails>
          {/each}
        {:else if destination}
          <BusJourneyDetails {origin} {destination} routes={[]} trips={[]} {live} includeDeparted={false} {busCopy}
            {thumbnails} {translated} onBack={() => open({ from: originId })} onRoute={openRoute} />
        {:else}
          <p class="py-5 text-sm text-muted-foreground">{busCopy.board.chooseDestination}</p>
        {/if}
      </div>
    </div>
  {:else}
    <BusCampusPicker {origins} routes={activeRoutes} service={schedule.service} {busCopy} {thumbnails}
      onOrigin={(from) => open({ from })} onDirectory={() => open({ view: "routes" })}>
      {#snippet additionalOrigins()}
        {#each feederRoutes as route (route.id)}
          <Button variant="ghost" size="block" class="h-auto min-w-0 flex-col items-stretch gap-0 overflow-hidden rounded-xl border p-0 text-left hover:border-primary"
            data-bus-origin={route.id} onclick={() => openFeeder(route, route.transfer)}>
            <span class="grid h-[66px] place-items-center bg-muted @min-[736px]/bus:h-[86px]">
              <span class="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1.5 text-xs font-semibold text-primary-text">
                <TrainFrontIcon aria-hidden="true" size={16} />
                {translated ? "Line " + route.line.replace("号线", "") : route.line}
              </span>
            </span>
            <span class="flex min-h-11 justify-between gap-2 px-2.5 py-2.5 text-base font-semibold whitespace-normal @min-[736px]/bus:px-3.5">
              {translated ? route.transferEn : route.id + "地铁站"}<ChevronRightIcon class="shrink-0 self-center text-muted-foreground" size={15} />
            </span>
          </Button>
        {/each}
      {/snippet}
    </BusCampusPicker>
  {/if}
</div>
