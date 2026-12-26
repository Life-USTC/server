<script lang="ts">
import { Badge } from "#lib/components/ui/badge/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { formatShanghaiDate } from "#lib/time/shanghai-format.js";
import {
  publicationDetailHref,
  publicationListHref,
} from "@/features/publications/lib/publication-page-navigation";
import type { getMessages } from "@/i18n/messages.server";
import { type CampusEntry, periodText } from "../lib/timeline";

let {
  item,
  c,
  articleId,
  from = "/news/campus",
}: {
  item: CampusEntry;
  c: ReturnType<typeof getMessages>["campusUpdates"];
  articleId?: string;
  from?: string;
} = $props();
const href = $derived(publicationDetailHref(item.publicationId, from));
const changed = $derived(
  articleId !== undefined && articleId !== item.publicationId,
);
const closed = $derived(
  item.state === "cancelled" || item.state === "resolved",
);
</script>

<article class="grid min-w-0 gap-2 text-sm [overflow-wrap:anywhere]">
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
    <Badge variant={closed ? "outline" : "secondary"}>{c.kind[item.kind]}</Badge>
    {#if item.change === "update"}<span class="font-medium text-primary-text">
        {c.changed}
      </span>{/if}
    <span class:text-destructive-text={item.state === "cancelled"}>{c.state[item.state]}</span>
    {#if !articleId || changed}
      <span>{item.source}</span>
      {#if item.publishedAt}<time datetime={item.publishedAt.toISOString()}>
          {formatShanghaiDate(item.publishedAt)}
        </time>{/if}
    {/if}
  </div>
  <h3 class="record-title">
    {#if !articleId || changed}<a class="hover:underline" {href}>
        {item.title}
      </a>{:else}{item.title}{/if}
  </h3>
  <p class="font-medium tabular-nums" class:text-muted-foreground={closed}>{periodText(item, c)}</p>
  <dl class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 empty:hidden">
    {#if item.locations.length}<dt class="text-muted-foreground">{c.place}</dt>
      <dd>{item.locations.join(" · ")}</dd>{/if}
    {#if item.audiences.length}<dt class="text-muted-foreground">{c.audience}</dt>
      <dd>{item.audiences.join(" · ")}</dd>{/if}
    {#if item.action && !closed}<dt class="text-muted-foreground">{c.action}</dt>
      <dd>{item.action}</dd>{/if}
  </dl>
  {#if item.tags.length && !articleId}
    <div class="flex flex-wrap gap-x-3 text-primary-text">
      {#each [...new Set(item.tags)].slice(0, 5) as tag (tag)}<a
          class="hover:underline"
          href={publicationListHref({ query: tag, fold: true })}
        >
          #{tag}
        </a>{/each}
    </div>
  {/if}
  <details>
    <summary class="cursor-pointer text-muted-foreground hover:text-foreground">
      {c.evidence}
    </summary>
    <blockquote class="my-2 border-l-2 pl-3 leading-relaxed whitespace-pre-line">
      {item.evidence}
    </blockquote>
    {#if item.imageId}<a
        class="text-primary-text underline"
        target="_blank"
        rel="noopener"
        href={`/api/publications/images/${item.imageId}`}
      >
        {c.poster} ↗
      </a>{/if}
  </details>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
    {#if !articleId || changed}<Button variant="link" class="px-0" {href}>
        {changed ? c.latest : c.source}
      </Button>{/if}
    {#if !closed && item.state !== "ended" && item.state !== "past"}
      <Button class="px-0" variant="link" href={`/workspace/campus?occurrence=${encodeURIComponent(item.occurrence)}`}>
        {c.follow}
      </Button>
    {/if}
    {#if item.youngId}<Button
        variant="link"
        class="px-0"
        href={`/catalog/young-events/${item.youngId}`}
      >
        {c.young}
      </Button>{/if}
  </div>
</article>
