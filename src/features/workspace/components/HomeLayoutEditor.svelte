<script lang="ts">
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import GripVertical from "@lucide/svelte/icons/grip-vertical";
import { onDestroy, type Snippet, tick } from "svelte";
import { Button } from "#lib/components/ui/button/index.js";
import {
  type HomePanel,
  type HomeTile,
  homePresets,
  presetTiles,
} from "@/features/workspace/lib/home-layout";
import type { HomeLayoutLabels } from "@/features/workspace/lib/workspace-controller-types";

let {
  custom,
  boardCard,
  signedIn,
  panelNames,
  labels,
  applyLayout,
}: {
  custom: HomeTile[] | null;
  boardCard: Snippet<[HomePanel, boolean]>;
  signedIn: boolean;
  panelNames: Record<HomePanel, string>;
  labels: HomeLayoutLabels;
  applyLayout: (next: HomeTile[] | null) => void;
} = $props();

let editorRows = $state<HTMLOListElement>();
const tiles = $derived.by(() => {
  if (custom) return custom;
  const order: HomePanel[] = signedIn
    ? ["schedule", "bus", "shortcuts", "news", "activities", "weather"]
    : ["bus", "schedule", "shortcuts", "news", "activities", "weather"];
  return order.map((id) => ({ id, full: false }));
});

let drag = $state.raw<{
  pointer: number;
  id: HomePanel;
  x: number;
  y: number;
}>();
let target = $state<HomePanel>();
let frame = 0;

function cancel() {
  cancelAnimationFrame(frame);
  drag = undefined;
  target = undefined;
}
onDestroy(cancel);

function hit(x: number, y: number) {
  const row = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>("[data-layout-row]");
  return tiles.find((tile) => tile.id === row?.dataset.layoutRow)?.id;
}

function start(event: PointerEvent, id: HomePanel) {
  if (!event.isPrimary || event.button !== 0 || drag) return;
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture(event.pointerId);
  drag = { pointer: event.pointerId, id, x: event.clientX, y: event.clientY };
  const scroller = handle.closest<HTMLElement>("[data-shell-scroll-container]");
  function scroll() {
    if (!drag || !scroller) return;
    const { top, bottom } = scroller.getBoundingClientRect();
    const offset = drag.y < top + 44 ? -10 : drag.y > bottom - 44 ? 10 : 0;
    if (offset) {
      scroller.scrollBy(0, offset);
      target = hit(drag.x, drag.y);
    }
    frame = requestAnimationFrame(scroll);
  }
  frame = requestAnimationFrame(scroll);
}

function track(event: PointerEvent) {
  if (drag?.pointer !== event.pointerId) return;
  drag = { ...drag, x: event.clientX, y: event.clientY };
  target = hit(drag.x, drag.y);
}

function drop(event: PointerEvent) {
  if (drag?.pointer !== event.pointerId) return;
  const from = tiles.findIndex((tile) => tile.id === drag?.id);
  const destination = hit(event.clientX, event.clientY);
  const to = tiles.findIndex((tile) => tile.id === destination);
  cancel();
  if (from >= 0 && to >= 0 && from !== to) reorder(from, to);
}

function reorder(from: number, to: number) {
  const next = [...tiles];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  applyLayout(next);
}
const activePreset = $derived(
  custom &&
    homePresets.find((key) =>
      presetTiles(key).every(
        (tile, i) => tile.id === tiles[i].id && tile.full === tiles[i].full,
      ),
    ),
);

function toggleWidth(id: HomePanel) {
  applyLayout(
    tiles.map((tile) =>
      tile.id === id ? { ...tile, full: !tile.full } : tile,
    ),
  );
}

async function move(index: number, offset: -1 | 1) {
  const other = index + offset;
  if (other < 0 || other >= tiles.length) return;
  reorder(index, other);
  await tick();

  // Moving a keyed row can drop focus. At either end only the reverse move is enabled.
  const direction = other === 0 ? 1 : other === tiles.length - 1 ? -1 : offset;
  editorRows?.children[other]
    ?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]`)
    ?.focus();
}
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape") cancel(); }} onblur={cancel} />

<section id="home-layout-editor" aria-label={labels.label} class="@container/editor grid min-w-0 grid-cols-1 gap-3 border-y py-4 wrap-anywhere">
  <div class="grid grid-cols-1 gap-2 @min-[16rem]/editor:grid-cols-2 sm:flex sm:flex-wrap">
    <Button
      class="max-w-full whitespace-normal"
      variant={!custom ? "secondary" : "outline"}
      size="sm"
      aria-pressed={!custom}
      onclick={() => applyLayout(null)}
    >
      {labels.columns}
    </Button>
    {#each homePresets as key (key)}
      <Button
        size="sm"
        class="max-w-full whitespace-normal"
        variant={activePreset === key ? "secondary" : "outline"}
        aria-pressed={activePreset === key}
        data-preset={key}
        onclick={() => applyLayout(presetTiles(key))}
      >
        {labels[key]}
      </Button>
    {/each}
  </div>
  <p class="record-meta">{!custom ? labels.choose : labels.help}</p>
  <ol class="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2" bind:this={editorRows}>
    {#each tiles as tile, i (tile.id)}
      {@const name = panelNames[tile.id]}
      <li data-layout-row={tile.id} class={["@container/tile min-w-0 rounded-xl border bg-card", tile.full && "lg:col-span-2", drag?.id === tile.id ? "opacity-50" : target === tile.id && "ring-2 ring-primary"]}>
        <div class="flex flex-wrap items-center justify-between gap-1 p-2">
          <div class="flex min-h-11 min-w-0 flex-1 basis-28 cursor-grab touch-none items-center gap-1 rounded-md px-1 text-sm font-medium select-none hover:bg-accent active:cursor-grabbing"
            role="group" aria-label={name} data-drag-handle
            onpointerdown={(event) => start(event, tile.id)}
            onpointermove={track} onpointerup={drop} onpointercancel={cancel} onlostpointercapture={cancel}>
            <GripVertical aria-hidden="true" class="size-5 shrink-0 text-muted-foreground" />
            {name}
          </div>
          <div class="grid max-w-full grid-cols-[1fr_auto_auto] items-center gap-1 @max-[12rem]/tile:w-full @max-[12rem]/tile:grid-cols-2">
            <Button
              variant="outline" size="sm" data-width-toggle
              class="whitespace-normal @max-[12rem]/tile:col-span-full"
              aria-label={name + " · " + labels.full} aria-pressed={tile.full}
              onclick={() => toggleWidth(tile.id)}
            >
              {tile.full ? labels.full : labels.half}
            </Button>
            <Button
              variant="ghost" size="icon" class="@max-[12rem]/tile:w-full" icon={ArrowUp} data-move="-1"
              disabled={i === 0} aria-label={labels.up + " · " + name}
              onclick={() => move(i, -1)}
            />
            <Button
              variant="ghost" size="icon" class="@max-[12rem]/tile:w-full" icon={ArrowDown} data-move="1"
              disabled={i === tiles.length - 1} aria-label={labels.down + " · " + name}
              onclick={() => move(i, 1)}
            />
          </div>
        </div>
        <div inert class="pointer-events-none max-h-24 overflow-hidden [&_[data-home-card-header]]:hidden [&_[data-slot=card]]:rounded-none rounded-b-xl border-t mask-b-from-60% [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:shadow-none">
          {@render boardCard(tile.id, tile.full)}
        </div>
      </li>
    {/each}
  </ol>
  {#if drag}
    <div aria-hidden="true" class="pointer-events-none fixed z-50 max-w-[65vw] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-card px-4 py-2 font-medium shadow-lg" style:left={drag.x + "px"} style:top={drag.y + "px"}>{panelNames[drag.id]}</div>
  {/if}
</section>
