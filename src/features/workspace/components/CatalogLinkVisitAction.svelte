<script lang="ts">
import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
import { cn } from "#lib/utils.js";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import type { WorkspaceOverviewLinkItem } from "@/features/workspace/lib/workspace-controller-types";
import CatalogLinkIcon from "./CatalogLinkIcon.svelte";

let {
  link,
  compact = false,
  pinnable = false,
}: {
  link: WorkspaceOverviewLinkItem;
  compact?: boolean;
  pinnable?: boolean;
} = $props();

const hostname = $derived(new URL(link.url).hostname);
const detailsId = $derived(
  `catalog-link-${link.slug}-${compact ? "row" : "card"}-details`,
);
</script>

<a
  class={cn(
    "relative grid h-full min-w-0 grid-cols-1 @min-[15rem]/site:grid-cols-[auto_minmax(0,1fr)] items-start bg-card text-left text-card-foreground transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
    compact
      ? "gap-x-2.5 gap-y-2 px-3 py-2.5 @min-[15rem]/site:gap-y-1 @min-[15rem]/site:pe-14"
      : "min-h-32 gap-x-3 gap-y-2.5 rounded-xl border border-border p-3 @min-[15rem]/site:grid-rows-[auto_1fr] @min-[15rem]/site:p-4 hover:border-primary-text/40",
  )}
  data-slot={compact ? "catalog-link-row" : "catalog-link-card"}
  aria-label={link.title}
  aria-describedby={detailsId}
  href={catalogLinkVisitHref(link.slug)}
  rel="noopener noreferrer"
  target="_blank"
>
  <span
    class={cn(
      "grid shrink-0 place-items-center bg-primary/10 text-primary-text",
      "size-9 rounded-lg",
      compact && "@min-[15rem]/site:row-span-2",
    )}
    data-slot="catalog-link-icon"
    aria-hidden="true"
  >
    <CatalogLinkIcon slug={link.slug} class={compact ? "size-4" : "size-5"} />
  </span>
  <span class={cn(
    "min-w-0 font-semibold leading-snug [overflow-wrap:anywhere]",
    compact ? "text-sm" : "self-center text-base @min-[15rem]/site:pe-9",
  )}>
    {link.title}
  </span>
  <span
    class={cn(
      "grid min-w-0 gap-1 text-muted-foreground",
      !compact && "col-span-full h-full content-between gap-2",
    )}
    id={detailsId}
  >
    <span class="text-sm leading-snug [overflow-wrap:anywhere]">{link.description}</span>
    <span class="text-xs leading-snug [overflow-wrap:anywhere]">{hostname}</span>
  </span>
  {#if !pinnable}
    <ArrowUpRight
      class="absolute end-4 top-4 size-4 text-muted-foreground"
      aria-hidden="true"
    />
  {/if}
</a>
