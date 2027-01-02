<script lang="ts">
import type { Snippet } from "svelte";
import PageHeader from "#lib/components/PageHeader.svelte";
import type { youngEventStatus } from "@/features/young/lib/young-event-status";
import type { ActivityDetailData } from "../lib/activity";
import ActivityFollow from "./ActivityFollow.svelte";
import ActivityIdentity from "./ActivityIdentity.svelte";
import ActivityOverview from "./ActivityOverview.svelte";

let {
  data,
  status,
  class: className,
  belowTitle,
  officialActions,
  showPoster = false,
}: {
  data: ActivityDetailData;
  status?: ReturnType<typeof youngEventStatus>;
  class?: string;
  belowTitle?: Snippet;
  officialActions?: Snippet;
  showPoster?: boolean;
} = $props();
</script>

<section class={["page-frame page-frame-content detail-frame-gutter relative grid min-w-0 gap-6 pb-8", !showPoster && "page-top-inset", className]}>
  <PageHeader title={data.activity.title} {belowTitle}>
    {#snippet eyebrowContent()}
      <ActivityIdentity {data} {status} />
    {/snippet}
  </PageHeader>
  <ActivityOverview {data}>
    {#snippet actions()}
      <div class="grid min-w-0 gap-3">
        {#if officialActions}{@render officialActions()}{/if}
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <ActivityFollow activityId={data.activity.activityId} title={data.activity.title} locale={data.locale} youngCopy={data.copy.youngEvents.workspace} reminders />
        </div>
      </div>
    {/snippet}
  </ActivityOverview>
</section>
