<script lang="ts">
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import { tick } from "svelte";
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
  panelNames,
  labels,
  applyLayout,
}: {
  custom: HomeTile[] | null;
  panelNames: Record<HomePanel, string>;
  labels: HomeLayoutLabels;
  applyLayout: (next: HomeTile[] | null) => void;
} = $props();

let editorRows = $state<HTMLOListElement>();
const tiles = $derived(custom ?? []);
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
  const next = [...tiles];
  const other = index + offset;
  if (other < 0 || other >= next.length) return;
  [next[index], next[other]] = [next[other], next[index]];
  applyLayout(next);
  await tick();

  // Moving a keyed row can drop focus. At either end only the reverse move is enabled.
  const direction = other === 0 ? 1 : other === next.length - 1 ? -1 : offset;
  editorRows?.children[other]
    ?.querySelector<HTMLButtonElement>(`[data-move="${direction}"]`)
    ?.focus();
}
</script>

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
  {#if custom}
    <ol class="divide-y" bind:this={editorRows}>
      {#each tiles as tile, i (tile.id)}
        {@const name = panelNames[tile.id]}
        <li data-layout-row={tile.id} class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="text-sm font-medium">{name}</span>
          <div class="grid max-w-full grid-cols-[1fr_auto_auto] items-center gap-1 @max-[12rem]/editor:w-full @max-[12rem]/editor:grid-cols-2">
            <Button
              variant="outline" size="sm" data-width-toggle
              class="whitespace-normal @max-[12rem]/editor:col-span-full"
              aria-label={name + " · " + labels.full} aria-pressed={tile.full}
              onclick={() => toggleWidth(tile.id)}
            >
              {tile.full ? labels.full : labels.half}
            </Button>
            <Button
              variant="ghost" size="icon" class="@max-[12rem]/editor:w-full" icon={ArrowUp} data-move="-1"
              disabled={i === 0} aria-label={labels.up + " · " + name}
              onclick={() => move(i, -1)}
            />
            <Button
              variant="ghost" size="icon" class="@max-[12rem]/editor:w-full" icon={ArrowDown} data-move="1"
              disabled={i === tiles.length - 1} aria-label={labels.down + " · " + name}
              onclick={() => move(i, 1)}
            />
          </div>
        </li>
      {/each}
    </ol>
  {/if}
</section>
