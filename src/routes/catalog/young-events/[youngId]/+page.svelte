<script lang="ts">
import PageHeader from "#lib/components/PageHeader.svelte";
import ActivityFacts from "@/features/activities/components/ActivityFacts.svelte";
import ActivityFollow from "@/features/activities/components/ActivityFollow.svelte";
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
    publications={data.publications}
    locations={data.locations}
    locale={data.locale}
    source={data.source}
  />
{:else}
  <article class="page-frame page-frame-content detail-frame-gutter page-top-inset grid min-w-0 gap-6 pb-8">
    <PageHeader title={data.activity.title} eyebrow={data.campusUpdates.state[data.activity.state]} inlineActions>
      {#snippet actions()}
        <ActivityFollow activityId={data.activity.activityId} title={data.activity.title} locale={data.locale} reminders />
      {/snippet}
    </PageHeader>
    <ActivityFacts activity={data.activity} labels={data.campusUpdates} locale={data.locale} />
  </article>
{/if}
