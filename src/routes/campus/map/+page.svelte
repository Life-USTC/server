<script lang="ts">
import { onMount } from "svelte";
import { mountMap } from "@/features/campus-map/engine/atlas-entry.js";
import { pushState, replaceState } from "$app/navigation";
import { page } from "$app/state";
import "@/features/campus-map/engine/map.css";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.mapCopy);

const preloadFiles = ["campuses", "district"];
const files = [
  ...preloadFiles,
  "rooms",
  "style",
  "sources",
  "profiles",
  "contained",
];

let failed = $state(false);
let ready = $state(false);
let selectedRoom = $state("");
onMount(() => {
  const controller = new AbortController();
  const { signal } = controller;
  let destroy: (() => void) | undefined;
  async function loadAsset(key: string) {
    const res = await fetch(`/atlas/${key}.json`, { signal });
    if (!res.ok) throw new Error(key);
    return res.json();
  }
  async function start() {
    const lite = page.url.searchParams.get("mode") === "2d";
    const entries = await Promise.all(
      files.map(async (key) => [key, await loadAsset(key)]),
    );
    if (signal.aborted) return;
    destroy = mountMap(
      {
        ...Object.fromEntries(entries),
        loadNearby: () => loadAsset("nearby"),
        lite,
        transit: { dates: {}, patterns: [], trips: {}, routes: {}, meta: {} },
        news: [],
      },
      {
        get state() {
          return page.state;
        },
        back: () => history.back(),
        pushState: (state: App.PageState, _title: string, url: URL) =>
          pushState(url, state),
        replaceState: (state: App.PageState, _title: string, url?: URL) =>
          replaceState(url ?? "", state),
      },
      signal,
      (room: string) => {
        selectedRoom = room;
      },
    );
    ready = true;
  }
  start().catch((error) => {
    if (!signal.aborted) {
      failed = true;
      console.error(error);
    }
  });
  return () => {
    controller.abort();
    destroy?.();
  };
});
</script>
<svelte:head>
  {#each preloadFiles as file (file)}
    <link rel="preload" href={`/atlas/${file}.json`} as="fetch" crossorigin="anonymous" />
  {/each}
</svelte:head>
<div class="atlas-frame">
 {#if failed}
 <p role="alert">{copy.loadFailed} <a href={page.url.href} data-sveltekit-reload>{copy.reload}</a></p>
 {:else}
<div id="atlas">
<div id="map-menu" popover="auto"><h3>{copy.campuses}</h3><nav aria-label={copy.chooseCampus} id="campuses"></nav><h3>{copy.metro}</h3><nav aria-label={copy.chooseMetroLine} id="rail-picker"></nav></div><div id="shell">
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div aria-label={copy.mapKeyboardHelp} id="mapview" role="application" tabindex="0">
<canvas aria-hidden="true" id="surround"></canvas><canvas aria-hidden="true" id="paper"></canvas><canvas aria-hidden="true" hidden="" id="scene"></canvas>
<div hidden="" id="ride-layer"></div><svg aria-hidden="true" id="streettrace"><path fill="none" stroke="var(--map-trace-stroke)" stroke-dasharray="9 6" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"></path></svg><div id="campus-labels"></div><div id="labels"></div><nav aria-label={copy.mapArea} id="ranges"></nav>
<button aria-label={copy.nearbyCampuses} class="float-panel" data-do="range" data-v="core" hidden="" id="inset" type="button"><canvas aria-hidden="true"></canvas><span aria-hidden="true" class="inset-tags"></span><span class="inset-bottom"></span></button>
<div class="floatbar"><button type="button" aria-controls="map-calendar" aria-label={copy.dateAndTime} data-do="time" id="when"></button><button type="button" aria-controls="map-menu" aria-label={copy.campusesAndMetro} data-do="choose-map" id="layer-tool"></button></div>
<div id="navtools"></div>
<div hidden="" id="legendbox"></div>
<div class="attribution"><span id="scale"></span><div class="fineprint">© <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> · <a href="https://map.ustc.edu.cn/" rel="noopener noreferrer" target="_blank">{copy.virtualCampus}</a></div></div>
<div aria-hidden="true" class="loading-mark">{copy.loadingModels}</div>
<aside aria-label={copy.placeHours} class="float-panel" hidden="" id="venue-pin"></aside><button aria-label={copy.searchOtherPlaces} class="float-panel" data-do="venue-search" hidden="" id="venue-search" type="button"></button></div>
<aside aria-label={copy.searchAndDetails} id="panel">
<button aria-label={copy.resizePanel} class="handle" data-do="expand" id="handle" type="button"><span></span></button>
<div class="panel-top">
<div class="search-box"><span aria-hidden="true" id="search-glyph"></span><input aria-label={copy.searchLabel} autocapitalize="characters" autocomplete="off" id="search" disabled={!ready} placeholder={copy.searchPlaceholder} spellcheck="false" type="search"/><button aria-label={copy.clearSearch} class="clear" data-do="clear" hidden="" id="clear" title={copy.clearSearch} type="button"></button><kbd id="slash">/</kbd></div>
{#if selectedRoom}
  <SaveButton type="room" id={selectedRoom} name={selectedRoom} compact />
{/if}
<nav aria-label={copy.mapFeatures} id="tabs"></nav><button aria-label={copy.collapsePanel} data-do="fold" id="fold-panel" type="button"></button>
</div>
<div id="content" tabindex="-1"></div>
</aside>
</div>
<dialog aria-labelledby="modal-title" id="modal"><div id="modal-inner"></div></dialog>
<div aria-live="polite" hidden="" id="toast" role="status"></div>




</div>
 {/if}
</div>
<style>
.atlas-frame {
  display: flex;
  height: 100%;
  min-height: 0;
  --primary-text: #086269;
  --background: #fff;
  --map-trace-stroke: #106f65;
}
:global(:root[data-theme="dark"]) .atlas-frame {
  --primary-text: #8edcd3;
  --background: #121e24;
  --map-trace-stroke: #8edcd3;
}
@media (prefers-color-scheme: dark) {
  :global(:root:not([data-theme])) .atlas-frame {
    --primary-text: #8edcd3;
    --background: #121e24;
    --map-trace-stroke: #8edcd3;
  }
}
</style>
