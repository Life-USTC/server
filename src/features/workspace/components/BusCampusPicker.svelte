<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import { defaultCampuses } from "@/features/bus/lib/bus-client-selection";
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
  copy,
  origin,
  destination,
  viewer,
  choose,
  canReverse,
}: {
  bus: WorkspaceBusData;
  copy: WorkspaceBusCopy;
  origin: number;
  destination: number;
  viewer: string | null | undefined;
  choose: (from: number, to: number) => void;
  canReverse: boolean;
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
const visible = $derived(
  [...new Set([...pinned, origin, destination])].flatMap((id) =>
    bus.campuses.filter((c) => c.id === id),
  ),
);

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
function select(start: boolean, id: number) {
  if (id === (start ? origin : destination)) return;
  if (id === (start ? destination : origin)) {
    if (canReverse) choose(destination, origin);
    return;
  }
  choose(start ? id : origin, start ? destination : id);
}
</script>

<div class="grid min-w-0 content-start gap-1">
  <div class="flex flex-wrap items-center justify-between gap-x-2">
    <h2 class="font-medium text-sm">{copy.frequentCampuses}</h2>
    <div class="flex flex-wrap">
      {#if edited}
        <Button variant="ghost" class="min-h-11 px-2 md:min-h-11" onclick={() => edited = defaults}>{copy.resetCampuses}</Button>
      {/if}
      <Button variant="ghost" class="min-h-11 px-2 text-primary-text md:min-h-11" aria-expanded={!!edited} disabled={viewer === undefined || (edited !== undefined && edited.length < 2)} onclick={() => edited ? finish() : edited = pinned}>
        {edited ? copy.doneCampuses : copy.editCampuses}
      </Button>
    </div>
  </div>
  {#if edited}
    <div role="group" aria-label={copy.frequentCampuses} class="flex flex-wrap gap-1">
      {#each bus.campuses as campus (campus.id)}
        {@const active = edited.includes(campus.id)}
        <Button variant={active ? "primary" : "outline"} class="min-h-11 min-w-11 max-w-full whitespace-normal px-3 md:min-h-11" aria-pressed={active} onclick={() => toggleCampus(campus.id)}>{campus.namePrimary}</Button>
      {/each}
    </div>
    <p class="text-xs text-muted-foreground">{copy.campusesHint}</p>
  {:else}
    {#each [true, false] as start (start)}
      {@const label = start ? copy.fromCampus : copy.toCampus}
      <div role="group" aria-label={label} class="flex min-w-0 items-baseline gap-2">
        <span class="shrink-0 text-sm text-muted-foreground">{label}</span>
        <div class="flex min-w-0 flex-wrap gap-1">
          {#each visible as campus (campus.id)}
            {@const active = campus.id === (start ? origin : destination)}
            <Button class="min-h-11 min-w-11 max-w-full whitespace-normal px-3 md:min-h-11" variant={active ? "primary" : "outline"} aria-pressed={active}
              disabled={!canReverse && campus.id === (start ? destination : origin)}
              onclick={() => select(start, campus.id)}>{campus.namePrimary}</Button>
          {/each}
        </div>
      </div>
    {/each}
  {/if}
  {#if failed}<p role="status" class="text-sm text-destructive-text">{copy.storageFailed}</p>{/if}
</div>
