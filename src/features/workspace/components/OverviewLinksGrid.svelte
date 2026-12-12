<script lang="ts">
import LinkIcon from "@lucide/svelte/icons/link";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import { WORKSPACE_OVERVIEW_PREVIEW_LIMIT } from "@/features/workspace/lib/overview-preview";
import type {
  WorkspaceCopy,
  WorkspaceLinkPinSubmit,
  WorkspaceOverviewLinkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import CatalogLinkIcon from "./CatalogLinkIcon.svelte";
import HomeSection from "./HomeSection.svelte";
import LinksTabPinButton from "./LinksTabPinButton.svelte";
import OverviewSection from "./OverviewSection.svelte";
import type { WorkspaceCalendarTabHref } from "./workspace-calendar-component-types";
export let title: string | undefined = undefined;

export let workspaceCopy: WorkspaceCopy;
export let workspaceTabHref: WorkspaceCalendarTabHref;
export let links: WorkspaceOverviewLinkItem[];
export let submitWorkspaceLinkPin: WorkspaceLinkPinSubmit;
export let updatingCatalogLinkSlug: string | null;
let className = "";

export { className as class };

const previewLimit = WORKSPACE_OVERVIEW_PREVIEW_LIMIT;
$: previewLinks = links.slice(0, previewLimit);
</script>

{#snippet linksBody()}
    <div class="grid min-w-0 grid-cols-1 gap-1 @md/home-card:grid-cols-2 @4xl/home-card:grid-cols-4">
      {#each previewLinks as link (link.slug)}
        <div class="group relative min-w-0">
          <a
            class="flex w-full min-w-0 items-center gap-3 rounded-lg ps-2 pe-10 py-2.5 text-left transition-colors hover:bg-muted/50"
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
          <div
            class={`absolute top-2 right-1 ${link.isPinned ? "" : "md:pointer-fine:pointer-events-none md:pointer-fine:opacity-0 md:pointer-fine:transition-opacity md:pointer-fine:group-focus-within:pointer-events-auto md:pointer-fine:group-focus-within:opacity-100 md:pointer-fine:group-hover:pointer-events-auto md:pointer-fine:group-hover:opacity-100"}`}
          >
            <LinksTabPinButton
              {link}
              linkReturnTo={workspaceTabHref("overview")}
              {workspaceCopy}
              {submitWorkspaceLinkPin}
              {updatingCatalogLinkSlug}
            />
          </div>
        </div>
      {/each}
    </div>
{/snippet}
{#if title}
  <HomeSection {title} icon={LinkIcon} href="/catalog/links" linkLabel={workspaceCopy.viewAll as string} >{@render linksBody()}</HomeSection>
{:else}
<OverviewSection
  class={className}
  href="/catalog/links"

  title={title ?? workspaceCopy.linkHub.title}
  viewAllHref="/catalog/links"
  viewAllLabel={workspaceCopy.viewAll as string}
  viewAllVisible={Boolean(title) || links.length > previewLimit}
>
  {@render linksBody()}
</OverviewSection>
{/if}
