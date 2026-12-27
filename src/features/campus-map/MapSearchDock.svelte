<script lang="ts">
import Search from "@lucide/svelte/icons/search";
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import X from "@lucide/svelte/icons/x";
import SaveButton from "@/features/saved-items/components/SaveButton.svelte";
import type { getMessages } from "@/i18n/messages.server";

let {
  copy,
  ready,
  selectedRoom,
}: {
  copy: ReturnType<typeof getMessages>["campusMap"];
  ready: boolean;
  selectedRoom: string;
} = $props();
</script>

<div class="panel-top" id="search-dock">
  <div class="search-box">
    <span aria-hidden="true" id="search-glyph"><Search class="ico" size={18} strokeWidth={1.85} /></span>
    <input aria-label={copy.searchLabel} autocapitalize="characters" autocomplete="off" id="search"
      disabled={!ready} placeholder={copy.searchPlaceholder} spellcheck="false" type="search" />
    <button aria-label={copy.clearSearch} class="clear" data-do="clear" hidden id="clear"
      title={copy.clearSearch} type="button"><X aria-hidden="true" class="ico" size={16} strokeWidth={1.85} /></button>
    <kbd id="slash">/</kbd>
  </div>
  {#if selectedRoom}
    <SaveButton type="room" id={selectedRoom} name={selectedRoom} compact />
  {/if}
  <button aria-label={copy.collapsePanel} data-do="fold" disabled={!ready} id="fold-panel" type="button"></button>
  <button aria-label={copy.filterPlaces} disabled={!ready} id="place-filter" popovertarget="filter-menu" type="button">
    <SlidersHorizontal class="ico" size={17} aria-hidden="true" strokeWidth={1.85} />
  </button>
  <div id="filter-menu" popover="auto"></div>
</div>
