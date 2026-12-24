<script lang="ts">
import { onMount } from "svelte";
import BusMapContent from "@/features/bus/components/BusMapContent.svelte";
import { REFRESH_MS } from "@/features/bus/components/bus-transit-map-layout";
import {
  busViewHref,
  readBusJourney,
} from "@/features/bus/lib/bus-journey-url";
import { invalidateAll } from "$app/navigation";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();

let refreshing = $state(false);
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

const journey = $derived(readBusJourney(page.url.searchParams));
const copy = $derived(data.copy.busMap);

async function refreshMap() {
  refreshing = true;
  await invalidateAll();
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshing = false;
    refreshTimer = null;
  }, 800);
}

onMount(() => {
  const interval = setInterval(() => {
    void invalidateAll();
  }, REFRESH_MS);
  return () => {
    clearInterval(interval);
    if (refreshTimer) clearTimeout(refreshTimer);
  };
});
</script>

<svelte:head><title>{data.copy.metadata.busMap} - Life@USTC</title></svelte:head>

<BusMapContent
  backHref={busViewHref(journey, page.url.searchParams.get("view") === "timetable")}
  {copy}
  dayTypeLabels={data.copy.busDayType}
  network={data.data}
  {journey}
  {refreshing}
  {refreshMap}
/>
