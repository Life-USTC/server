<script lang="ts">
import { cn } from "#lib/utils.js";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import type { WorkspaceOverviewLinkItem } from "@/features/workspace/lib/workspace-controller-types";
export let link: WorkspaceOverviewLinkItem;

let className = "";

export { className as class };
</script>

<a
  class={cn(
    "table-cell-action",
    className,
  )}
  href={catalogLinkVisitHref(link.slug)}
  rel="noopener noreferrer"
  target="_blank"
>
  <slot />
</a>
