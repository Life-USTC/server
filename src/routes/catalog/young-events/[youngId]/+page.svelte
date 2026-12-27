<script lang="ts">
import YoungEventDetailPage from "@/features/young/components/YoungEventDetailPage.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>{data.event?.name ?? data.copy.youngEvents.notFound} - Life@USTC</title>
</svelte:head>




{#if data.event}
  <YoungEventDetailPage
    copy={data.copy}
    event={data.event}
    publications={data.publications}
    locations={data.locations}
    locale={data.locale}
    source={data.source}
  />
{/if}
