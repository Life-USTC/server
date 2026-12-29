<script lang="ts">
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import type { Snippet } from "svelte";
import { publicationDetailHref } from "@/features/publications/lib/publication-page-navigation";
import { formatShanghaiDate } from "@/lib/time/shanghai-format";
import type { ActivityDetailData } from "../lib/activity";
import ActivityFacts from "./ActivityFacts.svelte";

let {
  data,
  actions,
  compact = false,
}: {
  data: ActivityDetailData;
  actions?: Snippet;
  compact?: boolean;
} = $props();

const activity = $derived(data.activity);
const copy = $derived(data.copy.youngEvents);
const headingId = $props.id();
const sourcesId = `${headingId}-sources`;
const zh = $derived(data.locale === "zh-cn");
const sourcesHeading = $derived.by(() => {
  if (
    !activity.publications.some(
      ({ publicationType }) => publicationType === "news",
    )
  )
    return copy.relatedPublications;
  if (
    activity.publications.every(
      ({ publicationType }) => publicationType === "news",
    )
  )
    return zh ? "相关报道" : "Related news";
  return zh ? "相关新闻与公告" : "Related news and notices";
});
</script>

<div data-activity-overview class={["grid min-w-0", compact ? "gap-5" : "gap-6"]}>
  <ActivityFacts {data} />

  {#if actions}
    {@render actions()}
  {/if}

  {#if activity.summary || activity.action}
    <section aria-labelledby={headingId} class="grid min-w-0 gap-2 wrap-anywhere">
      <h2 id={headingId} class="section-heading">{activity.summary ? data.campusUpdates.summary : copy.sectionNotes}</h2>
      {#if activity.summary}<p class="text-sm leading-7">{activity.summary}</p>{/if}
      {#if activity.action && !activity.summary?.includes(activity.action)}
        <p class="text-sm leading-7">{activity.action}</p>
      {/if}
    </section>
  {/if}

  {#if activity.publications.length}
    <section class="grid min-w-0 gap-2" aria-labelledby={sourcesId}>
      <h2 id={sourcesId} class="section-heading">{sourcesHeading}</h2>
      <ul class="min-w-0 divide-y rounded-lg border bg-card">
        {#each activity.publications as publication (publication.id)}
          {@const titleId = `${sourcesId}-${publication.id}`}
          <li>
            <a
              class="group flex min-h-12 min-w-0 items-center gap-3 rounded-md px-3 py-2 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              href={publicationDetailHref(publication.id,undefined,publication.publicationType)}
              aria-labelledby={titleId}
            >
              <span class="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                <span id={titleId} class="text-sm font-medium text-primary-text underline-offset-4 group-hover:underline">{publication.title}</span>
                <span class="record-meta flex flex-wrap items-baseline gap-x-2">
                  <span>{publication.source}</span>
                  {#if publication.publishedAt}
                    <span aria-hidden="true">·</span>
                    <time datetime={publication.publishedAt.toISOString()}>{formatShanghaiDate(publication.publishedAt)}</time>
                  {/if}
                </span>
              </span>
              <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>
