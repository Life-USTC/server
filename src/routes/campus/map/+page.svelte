<script lang="ts">
import { onMount } from "svelte";
import { mountMap } from "@/features/campus-map/engine/atlas-entry";
import type {
  MapAssets,
  MapData,
} from "@/features/campus-map/engine/atlas-types";
import { pushState, replaceState } from "$app/navigation";
import { page } from "$app/state";
import "@/features/campus-map/engine/map.css";
import { toast } from "@ui-sdk/svelte/toast";
import MapSearchDock from "@/features/campus-map/MapSearchDock.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
const copy = $derived(data.mapCopy);

const criticalPreloadFiles = [
  "campuses",
  "district",
  "rooms",
  "style",
] satisfies (keyof MapAssets)[];
type AtlasFiles = MapAssets & {
  nearby: Awaited<ReturnType<MapData["loadNearby"]>>;
};

let failed = $state(false);
let ready = $state(false);
let selectedRoom = $state("");
onMount(() => {
  const controller = new AbortController();
  const { signal } = controller;
  let destroy: (() => void) | undefined;
  async function loadAsset<K extends keyof AtlasFiles>(
    key: K,
  ): Promise<AtlasFiles[K]> {
    const res = await fetch(`/atlas/${key}.json`, { signal });
    if (!res.ok) throw new Error(key);
    // The site serves these versioned map files from the checked atlas inventory.
    return (await res.json()) as AtlasFiles[K];
  }
  async function start() {
    const lite = page.url.searchParams.get("mode") === "2d";
    const focused3d =
      !lite &&
      ["campus", "place", "floor", "room"].some((key) =>
        page.url.searchParams.has(key),
      );
    const warmGpu = () =>
      void import("@life-ustc/campus-map/gpu").catch(() => undefined);
    const [campuses, district, rooms, style, sources, profiles, contained] =
      await Promise.all([
        loadAsset("campuses"),
        loadAsset("district"),
        loadAsset("rooms"),
        loadAsset("style"),
        loadAsset("sources"),
        loadAsset("profiles"),
        loadAsset("contained"),
      ]);
    if (signal.aborted) return;
    if (focused3d) warmGpu();
    destroy = mountMap(
      {
        campuses,
        district,
        rooms,
        style,
        sources,
        profiles,
        contained,
        loadNearby: () => loadAsset("nearby"),
        lite,
      },
      {
        history: {
          get state() {
            return page.state;
          },
          back: () => history.back(),
          pushState: (state, _title, url) => pushState(url, state),
          replaceState: (state, _title, url) => replaceState(url ?? "", state),
        },
        signal,
        onRoomChange: (room) => {
          selectedRoom = room;
        },
        toast(message) {
          if (!signal.aborted)
            toast(message, { id: "campus-map", duration: 3800 });
        },
      },
    );
    if (!focused3d) {
      if ("requestIdleCallback" in window)
        window.requestIdleCallback(warmGpu, { timeout: 1500 });
      else setTimeout(warmGpu, 0);
    }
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
    toast.dismiss("campus-map");
    destroy?.();
  };
});
</script>
<svelte:head>
  {#each criticalPreloadFiles as file (file)}
    <link rel="preload" href={`/atlas/${file}.json`} as="fetch" crossorigin="anonymous" />
  {/each}
</svelte:head>
<div class="atlas-frame">
  {#if failed}
    <p role="alert">{copy.loadFailed} <a href={page.url.href} data-sveltekit-reload>{copy.reload}</a></p>
  {:else}
    <div id="atlas">
      <div id="map-menu" popover="manual">
        <h3>{copy.campuses}</h3>
        <nav aria-label={copy.chooseCampus} id="campuses"></nav>
        <h3>{copy.metro}</h3>
        <nav aria-label={copy.chooseMetroLine} id="rail-picker"></nav>
        <nav aria-label={copy.mapFeatures} id="tabs"></nav>
      </div>
      <div id="shell">
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div aria-label={copy.mapKeyboardHelp} id="mapview" role="application" tabindex="0">
          <canvas aria-hidden="true" id="surround"></canvas>
          <canvas aria-hidden="true" id="paper"></canvas>
          <canvas aria-hidden="true" hidden id="scene"></canvas>
          <div hidden id="ride-layer"></div>
          <svg aria-hidden="true" id="streettrace">
            <path fill="none" stroke="var(--map-trace-stroke)" stroke-dasharray="9 6"
              stroke-linecap="round" stroke-linejoin="round" stroke-width="4"></path>
          </svg>
          <div id="campus-labels"></div>
          <div id="labels"></div>
          <nav aria-label={copy.mapArea} id="ranges"></nav>
          <button aria-label={copy.nearbyCampuses} class="float-panel" data-do="range" data-v="core"
            hidden id="inset" type="button">
            <canvas aria-hidden="true"></canvas>
            <span aria-hidden="true" class="inset-tags"></span>
            <span class="inset-bottom"></span>
          </button>
          <div class="floatbar">
            <button type="button" aria-label={copy.showAllAed} title={copy.showAllAed} data-do="aed" disabled={!ready} id="aed-tool">AED</button>
            <button type="button" aria-controls="map-calendar" aria-label={copy.dateAndTime} data-do="time" disabled={!ready} id="when"></button>
            <button type="button" aria-controls="map-menu" aria-label={copy.campusesAndMetro} data-do="choose-map" disabled={!ready} id="layer-tool"></button>
          </div>
          <div id="navtools"></div>
          <div hidden id="legendbox"></div>
          <div class="attribution">
            <span id="scale"></span>
            <div class="fineprint">
              © <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a>
              · <a href="https://map.ustc.edu.cn/" rel="noopener noreferrer" target="_blank">{copy.virtualCampus}</a>
            </div>
          </div>
          <div aria-hidden="true" class="loading-mark">{copy.loadingModels}</div>
          <aside aria-label={copy.placeHours} class="float-panel" hidden id="venue-pin"></aside>
          <button aria-label={copy.searchOtherPlaces} class="float-panel" data-do="venue-search" hidden id="venue-search" type="button"></button>
        </div>
        <aside aria-label={copy.searchAndDetails} id="panel">
          <button aria-label={copy.resizePanel} class="handle" data-do="expand" disabled={!ready} id="handle" type="button"><span></span></button>
          <div id="content" tabindex="-1"></div>
        </aside>
        <MapSearchDock {copy} {ready} {selectedRoom} />
      </div>
      <dialog aria-labelledby="modal-title" id="modal"><div id="modal-inner"></div></dialog>
      <div aria-label={copy.dateAndTime} role="group" id="map-calendar" popover="manual"></div>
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
