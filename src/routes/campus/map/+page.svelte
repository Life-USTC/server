<script lang="ts">
import { onMount } from "svelte";
import { mountMap } from "@/features/campus-map/engine/atlas-entry.js";
import { pushState, replaceState } from "$app/navigation";
import { page } from "$app/state";
import "@/features/campus-map/engine/map.css";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { PageData } from "./$types";

const preloadFiles = ["campuses", "district", "nearby"];
const files = [
  ...preloadFiles,
  "rooms",
  "style",
  "sources",
  "profiles",
  "contained",
];

let { data }: { data: PageData } = $props();
let failed = $state(false);
let ready = $state(false);
let selectedRoom = $state("");
onMount(() => {
  const controller = new AbortController();
  const { signal } = controller;
  let destroy: (() => void) | undefined;
  async function start() {
    const lite = page.url.searchParams.get("mode") === "2d";
    const entries = await Promise.all(
      files.map(async (key) => {
        const res = await fetch(`/atlas/${key}.json`, { signal });
        if (!res.ok) throw new Error(key);
        return [key, await res.json()];
      }),
    );
    if (signal.aborted) return;
    destroy = mountMap(
      {
        ...Object.fromEntries(entries),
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
  <title>{data.copy.nav.campusMap} · Life@USTC</title>
  {#each preloadFiles as file (file)}
    <link rel="preload" href={`/atlas/${file}.json`} as="fetch" crossorigin="anonymous" />
  {/each}
</svelte:head>
<div class="atlas-frame">
 {#if failed}
 <p role="alert">地图加载失败，<a href={page.url.href} data-sveltekit-reload>重新加载</a></p>
 {:else}
<div id="atlas">
<div id="map-menu" popover="auto"><h3>校区</h3><nav aria-label="选择校区" id="campuses"></nav><h3>合肥地铁</h3><nav aria-label="选择地铁线路" id="rail-picker"></nav></div><div id="shell">
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div aria-label="校园地图，可用方向键平移，加减键缩放，Home 键重置视角" id="mapview" role="application" tabindex="0">
<canvas aria-hidden="true" id="surround"></canvas><canvas aria-hidden="true" id="paper"></canvas><canvas aria-hidden="true" hidden="" id="scene"></canvas>
<div hidden="" id="ride-layer"></div><svg aria-hidden="true" id="streettrace"><path fill="none" stroke="#106f65" stroke-dasharray="9 6" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"></path></svg><div id="campus-labels"></div><div id="labels"></div><nav aria-label="地图范围" id="ranges"></nav>
<button aria-label="放大查看相邻校区" class="float-panel" data-do="range" data-v="core" hidden="" id="inset" type="button"><canvas aria-hidden="true"></canvas><span aria-hidden="true" class="inset-tags"></span><span class="inset-bottom"></span></button>
<div class="floatbar"><button type="button" aria-controls="map-calendar" aria-label="日期与时间" data-do="time" id="when"></button><button type="button" aria-controls="map-menu" aria-label="校区与地铁" data-do="choose-map" id="layer-tool"></button></div>
<div id="navtools"></div>
<div hidden="" id="legendbox"></div>
<div class="attribution"><span id="scale"></span><div class="fineprint">© <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> · <a href="https://map.ustc.edu.cn/" rel="noopener noreferrer" target="_blank">中国科大虚拟校园</a></div></div>
<div aria-hidden="true" class="loading-mark">正在载入校区模型</div>
<aside aria-label="地点与开放时间" class="float-panel" hidden="" id="venue-pin"></aside><button aria-label="搜索其他地点" class="float-panel" data-do="venue-search" hidden="" id="venue-search" type="button"></button></div>
<aside aria-label="地图搜索与详情" id="panel">
<button aria-label="调整面板高度" class="handle" data-do="expand" id="handle" type="button"><span></span></button>
<div class="panel-top">
<div class="search-box"><span aria-hidden="true" id="search-glyph"></span><input aria-label="搜索教室、地点、机构或活动" autocapitalize="characters" autocomplete="off" id="search" disabled={!ready} placeholder="搜教室、地点、机构或活动" spellcheck="false" type="search"/><button aria-label="清空搜索" class="clear" data-do="clear" hidden="" id="clear" title="清空搜索" type="button"></button><kbd id="slash">/</kbd></div>
{#if selectedRoom}
  <SaveButton type="room" id={selectedRoom} name={selectedRoom} compact />
{/if}
<nav aria-label="地图功能" id="tabs"></nav><button aria-label="收起地图面板" data-do="fold" id="fold-panel" type="button"></button>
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
.atlas-frame{display:flex;height:100%;min-height:0;--primary-text:#086269;--background:white}
</style>
