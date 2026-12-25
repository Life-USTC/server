<script lang="ts">
import MapPin from "@lucide/svelte/icons/map-pin";

let {
  site,
  tile,
  zoom = 1,
  class: className = "",
}: {
  site: string;
  zoom?: number;
  tile: number[];
  class?: string;
} = $props();
</script>

<span class="relative block overflow-hidden rounded-md bg-muted {className}" aria-hidden="true">
  <img alt="" src={`/atlas/sites/${site}.webp`} loading="lazy" class="absolute origin-top-left max-w-none" style:transform={`scale(${zoom})`}
    style:left={`calc(50% - ${tile[0] * zoom}px)`} style:top={`calc(50% - ${tile[1] * zoom}px)`} />
  <MapPin size={18} fill="white" class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full text-primary-text" />
</span>
