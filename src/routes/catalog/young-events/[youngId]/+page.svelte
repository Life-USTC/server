<script lang="ts">
import ActivityDetailSection from "@/features/activities/components/ActivityDetailSection.svelte";
import YoungEventDetailPage from "@/features/young/components/YoungEventDetailPage.svelte";
import type { PageData } from "./$types";

let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>{data.activity.title} - Life@USTC</title>
</svelte:head>

{#if data.event}
  <YoungEventDetailPage
    copy={data.copy}
    event={data.event}
    activity={data.activity}
    campusUpdates={data.campusUpdates}
    locations={data.locations}
    locale={data.locale}
    source={data.source}
  />
{:else}
  <ActivityDetailSection {data} />
{/if}
