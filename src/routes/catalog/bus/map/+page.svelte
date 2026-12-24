<script lang="ts">
import BusMapContent from "@/features/bus/components/BusMapContent.svelte";
import { REFRESH_MS } from "@/features/bus/components/bus-transit-map-layout";
import {
  busViewHref,
  readBusJourney,
} from "@/features/bus/lib/bus-journey-url";
import { invalidate } from "$app/navigation";
import { page } from "$app/state";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();

let refreshing = $state(false);
let loading = $state(false);

const journey = $derived(readBusJourney(page.url.searchParams));
const copy = $derived(data.copy.busMap);

async function refreshMap(manual = true) {
  if (loading) return;
  loading = true;
  refreshing = manual;
  try {
    await invalidate("bus:map", true);
  } finally {
    loading = false;
    refreshing = false;
  }
}

$effect(() => {
  if (loading) return;
  const dueAt = Date.now() + (data.data?.refreshAfterMs ?? REFRESH_MS);
  let timer: ReturnType<typeof setTimeout>;

  function schedule() {
    clearTimeout(timer);
    if (document.hidden) return;
    timer = setTimeout(
      () => {
        if (!document.hidden) void refreshMap(false);
      },
      Math.max(0, dueAt - Date.now()),
    );
  }

  schedule();
  document.addEventListener("visibilitychange", schedule);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", schedule);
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
  refreshMap={() => refreshMap()}
/>
