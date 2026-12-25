<script lang="ts">
import CollectionPage from "#lib/components/CollectionPage.svelte";
import WeatherPage from "@/features/weather/components/WeatherPage.svelte";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();
</script>

<CollectionPage title={data.copy.title} description={data.copy.description} panel={false}>
  <WeatherPage locations={data.locations} copy={data.copy} />
</CollectionPage>
