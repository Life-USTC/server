<script lang="ts">
import { cn } from "#lib/utils.js";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import type { WorkspaceOverviewLinkItem } from "@/features/workspace/lib/workspace-controller-types";
import CatalogLinkIcon from "./CatalogLinkIcon.svelte";

let {
  link,
  compact = false,
  reserveActionSpace = false,
}: {
  link: WorkspaceOverviewLinkItem;
  compact?: boolean;
  reserveActionSpace?: boolean;
} = $props();

const hostname = $derived(new URL(link.url).hostname);
const detailsId = $derived(
  `catalog-link-${link.slug}-${compact ? "row" : "card"}-details`,
);
</script>

<a
  class={cn(
    "grid h-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start bg-card text-left text-card-foreground transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
    compact
      ? "gap-2.5 px-3 py-2.5"
      : "min-h-32 gap-3 rounded-xl border border-border p-4 hover:border-primary-text/40",
    reserveActionSpace && "pe-14",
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
      compact ? "size-9 rounded-lg" : "size-11 rounded-xl",
    )}
    data-slot="catalog-link-icon"
    aria-hidden="true"
  >
    <CatalogLinkIcon slug={link.slug} class={compact ? "size-4" : "size-5"} />
  </span>
  <span class="grid min-w-0 gap-1">
    <span class={cn("font-semibold leading-snug [overflow-wrap:anywhere]", compact ? "text-sm" : "text-base")}>
      {link.title}
    </span>
    <span class="grid min-w-0 gap-1 text-muted-foreground" id={detailsId}>
      <span class="text-sm leading-snug [overflow-wrap:anywhere]">{link.description}</span>
      <span class="text-xs leading-snug [overflow-wrap:anywhere]">{hostname}</span>
    </span>
  </span>
</a>
