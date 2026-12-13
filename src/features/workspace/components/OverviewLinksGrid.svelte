<script lang="ts">
import LinkIcon from "@lucide/svelte/icons/link";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import { WORKSPACE_OVERVIEW_PREVIEW_LIMIT } from "@/features/workspace/lib/overview-preview";
import type {
  HomeViewerData,
  WorkspaceLinkPinSubmit,
  WorkspaceOverviewLinkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import { workspaceTabHref } from "@/features/workspace/lib/workspace-nav";
import CatalogLinkIcon from "./CatalogLinkIcon.svelte";
import HomeSection from "./HomeSection.svelte";
import LinksTabPinButton from "./LinksTabPinButton.svelte";

let {
  title,
  workspaceCopy,
  links,
  submitWorkspaceLinkPin,
  updatingCatalogLinkSlug,
}: {
  title: string;
  workspaceCopy: Pick<
    HomeViewerData["copy"]["workspace"],
    "viewAll" | "linkHub"
  >;
  links: WorkspaceOverviewLinkItem[];
  submitWorkspaceLinkPin: WorkspaceLinkPinSubmit;
  updatingCatalogLinkSlug: string | null;
} = $props();
const previewLinks = $derived(links.slice(0, WORKSPACE_OVERVIEW_PREVIEW_LIMIT));
</script>

<HomeSection {title} icon={LinkIcon} href="/catalog/links" linkLabel={workspaceCopy.viewAll}>
  <div class="grid min-w-0 grid-cols-1 gap-1 @md/home-card:grid-cols-2 @4xl/home-card:grid-cols-4">
    {#each previewLinks as link (link.slug)}
      <div role="group" aria-label={link.title} class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
        <a
          class="flex w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/50"
          href={catalogLinkVisitHref(link.slug)}
          rel="noopener noreferrer"
          target="_blank"
        >
          <span
            aria-hidden="true"
            data-slot="catalog-link-icon"
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-text"
          >
            <CatalogLinkIcon slug={link.slug} class="size-4" />
          </span>
          <span class="record-title">{link.title}</span>
        </a>
        <LinksTabPinButton
          {link}
          linkReturnTo={workspaceTabHref("overview")}
          {workspaceCopy}
          {submitWorkspaceLinkPin}
          {updatingCatalogLinkSlug}
        />
      </div>
    {/each}
  </div>
</HomeSection>
