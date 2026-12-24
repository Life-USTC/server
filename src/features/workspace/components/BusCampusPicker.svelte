<script lang="ts">
import ArrowLeftRightIcon from "@lucide/svelte/icons/arrow-left-right";
import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
import { Button } from "#lib/components/ui/button/index.js";
import * as Popover from "#lib/components/ui/popover/index.js";
import { defaultCampuses } from "@/features/bus/lib/bus-client-selection";
import PlaceThumbnail from "@/features/campus-map/PlaceThumbnail.svelte";
import type { ShuttleThumbnails } from "@/features/campus-map/server/shuttle-thumbnails";
import type {
  WorkspaceBusCopy,
  WorkspaceBusData,
} from "@/features/workspace/lib/bus-tab-types";
import {
  getLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";

let {
  bus,
  fallbackCampuses,
  copy,
  origin,
  originOnly,
  thumbnails,
  destination,
  viewer,
  choose,
  canReverse,
  usual,
}: {
  bus: WorkspaceBusData;
  fallbackCampuses?: WorkspaceBusData["campuses"];
  copy: WorkspaceBusCopy;
  origin: number;
  originOnly: boolean;
  thumbnails: ShuttleThumbnails;
  destination: number;
  viewer: string | null | undefined;
  choose: (from: number, to: number) => void;
  canReverse: boolean;
  usual?: { startCampusId: number; endCampusId: number; label: string } | null;
} = $props();

const storageKey = $derived(
  `life-ustc:bus-campuses:v1:${viewer ? `user:${viewer}` : "guest"}`,
);
const defaults = $derived(defaultCampuses(bus));
let edited = $state.raw<number[]>();
let saved = $state.raw<number[]>();
let failed = $state(false);
function readCampuses(key: string) {
  try {
    const ids: unknown = JSON.parse(getLocalStorageItem(key) ?? "null");
    if (!Array.isArray(ids)) return;
    const valid = [
      ...new Set(
        ids.filter(
          (id): id is number =>
            Number.isInteger(id) && bus.campuses.some((c) => c.id === id),
        ),
      ),
    ];
    if (valid.length >= 2) return valid;
  } catch {
    // A stale or corrupt device preference must not block route planning.
  }
}
const pinned = $derived(
  saved ??
    (viewer === undefined ? undefined : readCampuses(storageKey)) ??
    defaults,
);
const groups = $derived([
  {
    label: copy.frequentCampuses,
    campuses: bus.campuses.filter((c) => pinned.includes(c.id)),
  },
  {
    label: copy.otherCampuses,
    campuses: bus.campuses.filter((c) => !pinned.includes(c.id)),
  },
]);

function toggleCampus(id: number) {
  if (!edited) return;
  edited = edited.includes(id)
    ? edited.filter((item) => item !== id)
    : [...edited, id];
}
function finish() {
  if (!edited || edited.length < 2) return;
  saved = edited;
  edited = undefined;
  const value = JSON.stringify(saved);
  setLocalStorageItem(storageKey, value);
  failed = getLocalStorageItem(storageKey) !== value;
}
// The same campus can use a different stop for the return journey.
function stopPreview(id: number) {
  const variants = thumbnails.stops[id];
  if (!variants) return null;
  const matches = bus.routes.flatMap((route) => {
    const stops = route.stops.map((stop) => stop.campus.id);
    const from = stops.indexOf(origin);
    if (
      from < 0 ||
      from === stops.length - 1 ||
      (!originOnly && stops.indexOf(destination) <= from)
    )
      return [];
    const table = bus.service?.tables.find(
      (t) => t.pattern !== "off" && t.routeIds.includes(route.id),
    );
    if (bus.service && !table) return [];
    const direction = `${stops[stops.indexOf(id) - 1]}-${id}`;
    if (direction in thumbnails.directions)
      return [thumbnails.directions[direction]];
    return [variants[table?.url ?? ""] ?? variants.default];
  });
  if (!matches.length) return variants.default;
  return matches.every((point) => point?.name === matches[0]?.name)
    ? matches[0]
    : null;
}

function select(start: boolean, id: number) {
  if (originOnly) {
    if (id === origin) return;
    const route = bus.routes.find((r) =>
      r.stops.slice(0, -1).some((stop) => stop.campus.id === id),
    );
    choose(
      id,
      route?.stops.at(-1)?.campus.id ??
        (id === destination ? origin : destination),
    );
    return;
  }
  if (id === (start ? origin : destination)) return;
  if (id === (start ? destination : origin)) {
    if (canReverse) choose(destination, origin);
    return;
  }
  choose(start ? id : origin, start ? destination : id);
}
</script>

<div class="@container/pair grid min-w-0 {originOnly ? "grid-cols-1" : "grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"} items-center gap-1 rounded-xl bg-muted/60 p-1 sm:gap-2">
  {#each (originOnly ? [true] : [true, false]) as start (start)}
    {@const label = start ? copy.fromCampus : copy.toCampus}
    {@const current = start ? origin : destination}
    {@const endpoint = bus.campuses.find(c => c.id === current) ?? fallbackCampuses?.find(c => c.id === current)}
    {#if !start}
      <Button variant="outline" size="icon" class="size-11 text-primary-text"
        aria-label={canReverse ? copy.planner.reverse : copy.noReturn}
        title={canReverse ? copy.planner.reverse : copy.noReturn}
        disabled={!canReverse} onclick={() => choose(destination, origin)}>
        <ArrowLeftRightIcon class="size-4" />
      </Button>
    {/if}
    <Popover.Root onOpenChange={() => edited = undefined}>
      <Popover.Trigger>
        {#snippet render({ props })}
          {@const point = stopPreview(current)}
          <Button {...props} variant="ghost" size="block" class="h-auto min-h-11 flex-col gap-1 rounded-lg px-1 py-1 text-sm max-md:text-sm @max-[13rem]/pair:px-1 hover:bg-background aria-expanded:bg-background sm:gap-2 sm:px-2">
            {#if point}
              <PlaceThumbnail site={point.site} tile={point.tile} class="h-16 w-full @min-[30rem]/pair:h-20" zoom={0.6} />
            {/if}
            <span class="flex w-full min-w-0 items-center gap-1">
              <span class="grid min-w-0 flex-1 gap-0.5">
                <span class="text-xs font-normal text-muted-foreground">{label}</span>
                <span class="text-sm font-medium wrap-anywhere">{endpoint?.namePrimary ?? copy.planner[start ? "start" : "end"]}</span>
              </span>
              <ChevronDownIcon aria-hidden="true" class="shrink-0 text-muted-foreground @max-[16rem]/pair:hidden" />
            </span>
          </Button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content role="dialog" aria-label={label} align={start ? "start" : "end"} alignOffset={-4} collisionPadding={20} sideOffset={12}
        class="max-h-[min(65dvh,var(--available-height,65dvh))] w-80 max-w-[min(calc(100%-40px),var(--available-width))] gap-2 overflow-y-auto p-3">
        <div class="flex flex-wrap items-center justify-between gap-x-1">
          <strong>{copy.frequentCampuses}</strong>
          <Button variant="ghost" class="min-h-11 px-2 text-primary-text max-md:text-sm md:min-h-11"
            disabled={viewer === undefined || (edited !== undefined && edited.length < 2)}
            onclick={() => edited ? finish() : edited = pinned}>
            {edited ? copy.doneCampuses : copy.editCampuses}
          </Button>
        </div>
        {#if edited}
          <div role="group" aria-label={copy.frequentCampuses} class="flex flex-wrap gap-1">
            {#each bus.campuses as campus (campus.id)}
              {@const active = edited.includes(campus.id)}
              <Button variant={active ? "primary" : "outline"} class="min-h-11 min-w-11 max-w-full whitespace-normal px-3 max-md:text-sm md:min-h-11" aria-pressed={active} onclick={() => toggleCampus(campus.id)}>{campus.namePrimary}</Button>
            {/each}
          </div>
          <p class="text-xs text-muted-foreground">{copy.campusesHint}</p>
          <Button variant="ghost" class="min-h-11 md:min-h-11" onclick={() => edited = defaults}>{copy.resetCampuses}</Button>
        {:else}
          {#each groups as group, i (group.label)}
            {#if group.campuses.length}
              {#if i}<span class="border-t pt-3 text-muted-foreground">{group.label}</span>{/if}
              <div role="group" aria-label={group.label} class="flex flex-wrap gap-1">
                {#each group.campuses as campus (campus.id)}
                  <Popover.Close disabled={!originOnly && !canReverse && campus.id === (start ? destination : origin)}
                    onclick={() => select(start, campus.id)}>
                    {#snippet render({ props })}
                      <Button {...props} class="min-h-11 min-w-11 max-w-full whitespace-normal px-3 max-md:text-sm md:min-h-11"
                        variant={campus.id === current ? "primary" : "outline"} aria-pressed={campus.id === current}>
                        {campus.namePrimary}
                      </Button>
                    {/snippet}
                  </Popover.Close>
                {/each}
              </div>
            {/if}
          {/each}
          {#if !originOnly && usual && (usual.startCampusId !== origin || usual.endCampusId !== destination)}
            <Popover.Close class="min-h-11 border-t pt-2 text-left text-primary-text"
              onclick={() => usual && choose(usual.startCampusId, usual.endCampusId)}>
              {copy.defaultJourney} · {usual.label}
            </Popover.Close>
          {/if}
        {/if}
        {#if failed}<p role="status" class="text-sm text-destructive-text">{copy.storageFailed}</p>{/if}
      </Popover.Content>
    </Popover.Root>
  {/each}
</div>
