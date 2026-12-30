<script lang="ts">
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import CampusEntry from "@/features/agent/components/CampusEntry.svelte";
import {
  activeDeadline,
  type Brief,
  isClosed,
  isPast,
  periodText,
  sourceExcerpts,
} from "@/features/agent/lib/timeline";
import { publicationListHref } from "../lib/publication-page-navigation";
import type { PublicationPageCopy } from "./publication-component-types";

let {
  brief,
  articleId,
  from,
  c,
}: {
  brief: Brief;
  articleId: string;
  from: string;
  c: PublicationPageCopy["campus"];
} = $props();

const updated = $derived(
  brief.items.some((i) => i.publicationId !== articleId),
);
// An earlier article's excerpts can repeat a superseded time or instruction.
const excerpts = $derived(
  sourceExcerpts(updated ? [] : brief.highlights, brief.items),
);
</script>

<section class="grid min-w-0 gap-3 border-y py-4 [overflow-wrap:anywhere]" aria-label={updated ? c.updated : c.summary}>
  {#if updated}
    <p class="text-sm font-medium">{c.superseded}</p>
  {:else}
    <div class="flex items-baseline gap-2">
      <h2 class="font-medium">{c.summary}</h2>
      <span class="record-meta">{c.review}</span>
    </div>
    <p class="leading-relaxed">{brief.summary}</p>
  {/if}
  {#each brief.items as item (item.occurrence)}
    <CampusEntry {item} {c} {articleId} {from} showTitle={brief.items.length > 1} />
  {/each}
  {#if excerpts.length || brief.items.length}
    <details class="text-sm">
      <summary class="cursor-pointer text-muted-foreground hover:text-foreground">{c.highlights}</summary>
      <div class="mt-3 grid min-w-0 gap-3 leading-relaxed">
        {#each brief.items as item (item.occurrence)}
          {@const tags = [...new Set(item.tags)].filter((tag) => !brief.tags.includes(tag))}
          <div class="grid gap-1">
            <h3 class="font-medium">{item.title}</h3>
            {#if activeDeadline(item)}
              <p class="tabular-nums">{periodText(item, c)}</p>
            {/if}
            {#if item.publicationId !== articleId}
              <p class="record-meta">
                {item.source}
                {#if item.publishedAt}<time datetime={item.publishedAt.toISOString()}>{formatShanghaiDate(item.publishedAt)}</time>{/if}
              </p>
            {/if}
            {#if brief.items.length === 1 && item.audiences.length}<p>{c.audience} · {item.audiences.join(" · ")}</p>{/if}
            {#if item.action && !isClosed(item.state) && !isPast(item.state)}
              <p>{c.action} · {item.action}</p>
            {/if}
            {#if tags.length}
              <div class="flex flex-wrap gap-x-3 text-primary-text">
                {#each tags as tag (tag)}
                  <a class="hover:underline" href={publicationListHref({ query: tag, fold: true })}>#{tag}</a>
                {/each}
              </div>
            {/if}
            {#if brief.items.length > 1}
              {@const number = excerpts.indexOf(item.evidence) + 1}
              <a class="text-primary-text hover:underline" href={`#campus-excerpt-${number}`}>{c.evidence} {number}</a>
            {/if}
            {#if item.imageId}
              <a class="text-primary-text underline" target="_blank" rel="noopener" href={`/api/publications/images/${item.imageId}`}>
                {c.poster} ↗
              </a>
            {/if}
          </div>
        {/each}
        {#each excerpts as text, index (text)}
          <div id={`campus-excerpt-${index + 1}`} class="scroll-mt-20 border-l-2 pl-3 target:border-primary">
            {#if brief.items.length > 1}<span class="record-meta">{c.evidence} {index + 1}</span>{/if}
            <blockquote class="whitespace-pre-line">{text}</blockquote>
          </div>
        {/each}
      </div>
    </details>
  {/if}
</section>
