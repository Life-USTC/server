<script lang="ts">
import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
import MapPinIcon from "@lucide/svelte/icons/map-pin";
import { Button } from "#lib/components/ui/button/index.js";
import type { FeederRoute } from "@/features/campus-map/server/feeder-routes";

interface Props {
  route: FeederRoute;
  boarding?: string | null;
  translated: boolean;
  backLabel: string;
  onBack: () => void;
}

let { route, boarding, translated, backLabel, onBack }: Props = $props();
const start = $derived(route.stops[0]);
const selected = $derived(
  route.stops.slice(0, -1).find(({ id }) => id === boarding) ?? start,
);
const [first, last] = $derived(route.hours.split("–"));

function mapHref(id: string) {
  return "/campus/map?" + new URLSearchParams({ place: id });
}
</script>

<section data-bus-route-timetable aria-labelledby="bus-route-title" class="grid min-w-0 gap-3">
  <Button variant="ghost" class="-ms-2 min-h-11 w-fit max-w-full px-2 whitespace-normal text-primary-text"
    data-bus-back onclick={onBack}>
    <ChevronLeftIcon />{backLabel}
  </Button>
  <h2 id="bus-route-title" data-bus-focus="route" tabindex="-1" class="text-lg font-semibold">
    {translated ? route.titleEn : route.title}
  </h2>
  <p class="text-sm text-muted-foreground">{translated ? "Board at" : "上车点"} · {selected.name}</p>
  <dl class="grid grid-cols-2 gap-2 rounded-lg border p-3 text-sm tabular-nums">
    <div>
      <dt class="text-muted-foreground">{translated ? "First departure at the terminus" : "始发站首班"}</dt>
      <dd class="text-lg font-semibold"><time>{first}</time></dd>
    </div>
    <div>
      <dt class="text-muted-foreground">{translated ? "Last departure at the terminus" : "始发站末班"}</dt>
      <dd class="text-lg font-semibold"><time>{last}</time></dd>
    </div>
    <div class="col-span-2 text-muted-foreground">{start.name}</div>
  </dl>
  <p class="text-sm text-muted-foreground">
    {translated ? "Other departures and intermediate stop times are unpublished." : "中途各站及其余班次的时刻未公布。"}
  </p>
  <ol class="grid divide-y rounded-lg border px-3" aria-label={translated ? "Stops in order" : "沿途站点"}>
    {#each route.stops as stop (stop.id)}
      <li class="flex min-h-11 items-center justify-between gap-2 py-2 text-sm">
        <a class="inline-flex min-h-7 items-center gap-1.5 hover:underline" href={mapHref(stop.id)}>
          <MapPinIcon size={14} class="shrink-0 text-primary-text" />{stop.name}
        </a>
        {#if stop.id === route.transfer}
          <span class="text-xs text-muted-foreground">{translated ? "Metro transfer" : `换乘${route.line}`}</span>
        {/if}
      </li>
    {/each}
  </ol>
  <div class="flex flex-wrap gap-x-4 gap-y-2 text-sm text-primary-text">
    <a class="hover:underline" href={"/campus/map?" + new URLSearchParams({ feeder: route.id, place: selected.id })}>
      {translated ? "View route on map" : "在地图查看线路"}
    </a>
    <a class="hover:underline" href={route.source} target="_blank" rel="noopener noreferrer">
      {translated ? "Service hours source" : "运营时间来源"}
    </a>
  </div>
</section>
