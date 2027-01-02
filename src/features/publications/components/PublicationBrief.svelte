<script lang="ts">
import { entryActivityId } from "@/features/activities/lib/activity";
import { activityTasks } from "@/features/agent/lib/activity-tasks";
import type { Brief } from "@/features/agent/lib/timeline";
import PublicationItemCard from "./PublicationItemCard.svelte";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  brief,
  articleId,
  from,
  summaryPrefix,
  fallbackSummary,
  c,
}: {
  brief: Brief;
  articleId: string;
  from: string;
  summaryPrefix: string;
  fallbackSummary: string;
  c: PublicationPageCopy["campus"];
} = $props();

const entries = $derived.by(() => {
  const seen = new Set<string>();
  const attached = new Set<string>();
  const cards = brief.items.flatMap((item) => {
    const activityId = item.kind === "activity" ? entryActivityId(item) : null;
    if (activityId && seen.has(activityId)) return [];
    if (activityId) seen.add(activityId);
    const tasks = activityId
      ? activityTasks(brief.items, item, item.youngEvent?.applyEndAt)
      : [];
    for (const task of tasks) attached.add(task.occurrence);
    return [{ item, activityId, tasks }];
  });
  return cards.filter(({ item }) => !attached.has(item.occurrence));
});
const updated = $derived(
  brief.items.some((i) => i.publicationId !== articleId && !i.youngId),
);
</script>

<div class="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
  {#each entries as { activityId, item, tasks } (item.occurrence)}
    <PublicationItemCard {item} {tasks} {activityId} {articleId} {from} {c} />
  {/each}
  {#if updated}
    <p class="text-sm font-medium">{c.superseded}</p>
  {:else if brief.summary || fallbackSummary}
    <p class="text-pretty text-sm leading-relaxed">{summaryPrefix}{brief.summary || fallbackSummary}</p>
  {/if}
</div>
