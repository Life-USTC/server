<script lang="ts">
import * as Tabs from "#lib/components/ui/tabs/index.js";
import { IsMobile } from "#lib/hooks/is-mobile.svelte.js";
import type {
  WeatherCopy,
  WeatherPageLocation,
} from "@/features/weather/server/weather-page-load";
import WeatherLocationPanel from "./WeatherLocationPanel.svelte";

let {
  locations,
  copy,
}: { locations: WeatherPageLocation[]; copy: WeatherCopy } = $props();
const isMobile = new IsMobile();
let activeCampus = $state("ustc-main");
</script>

{#if isMobile.current}
  <Tabs.Root bind:value={activeCampus}>
    <Tabs.List class="grid w-full grid-cols-2 group-data-horizontal/tabs:h-11" aria-label={copy.campusTabsLabel}>
      {#each locations as { locationKey } (locationKey)}
        <Tabs.Trigger value={locationKey} data-weather-tab={locationKey} class="text-sm">
          {copy.locationTabNames[locationKey]}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    {#each locations as location (location.locationKey)}
      <Tabs.Content value={location.locationKey} class="mt-3">
        <WeatherLocationPanel {location} {copy} />
      </Tabs.Content>
    {/each}
  </Tabs.Root>
{:else}
  <div class="grid min-w-0 items-start gap-6 md:grid-cols-2 xl:gap-10">
    {#each locations as location (location.locationKey)}
      <WeatherLocationPanel {location} {copy} />
    {/each}
  </div>
{/if}
