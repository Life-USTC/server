<script lang="ts">
export let title: string | undefined = undefined;
export let readOnlyReason: string | undefined = undefined;

import LinkIcon from "@lucide/svelte/icons/link";
import { catalogLinkVisitHref } from "@/features/catalog-links/lib/catalog-links";
import { WORKSPACE_OVERVIEW_PREVIEW_LIMIT } from "@/features/workspace/lib/overview-preview";
import type {
  WorkspaceCopy,
  WorkspaceLinkPinSubmit,
  WorkspaceOverviewLinkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import HomeSection from "./HomeSection.svelte";
import LinksTabPinButton from "./LinksTabPinButton.svelte";
import OverviewSection from "./OverviewSection.svelte";
import type { WorkspaceCalendarTabHref } from "./workspace-calendar-component-types";

export let workspaceCopy: WorkspaceCopy;
export let workspaceTabHref: WorkspaceCalendarTabHref;
export let linkIconLabel: (icon: string) => string;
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
      {#each previewLinks as link}
        <div class="group relative min-w-0">
          <svelte:element
            this={readOnlyReason ? "button" : "a"}
            disabled={readOnlyReason ? true : undefined}
            type={readOnlyReason ? "button" : undefined}
            title={readOnlyReason}
            class="flex w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/50"
            class:pe-10={true}
            href={readOnlyReason ? undefined : catalogLinkVisitHref(link.slug)}
            rel="noopener noreferrer"
            target="_blank"
          >
            <span
              aria-hidden="true"
              class="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium"
            >
              {linkIconLabel(link.icon)}
            </span>
            <span class="grid min-w-0 gap-0.5">
              <span class="record-title">{link.title}</span>
              {#if readOnlyReason && !title}<span class="text-muted-foreground text-xs">{workspaceCopy.linkHub.filterVisits}: {link.clickCount}</span>{/if}
            </span>
          </svelte:element>
          <div
            class={`absolute top-2 right-1 ${link.isPinned || readOnlyReason ? "" : "md:pointer-events-none md:opacity-0 md:transition-opacity md:group-focus-within:pointer-events-auto md:group-focus-within:opacity-100 md:group-hover:pointer-events-auto md:group-hover:opacity-100"}`}
          >
            <LinksTabPinButton
              {readOnlyReason}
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
  <HomeSection {title} icon={LinkIcon} href="/catalog/links" linkLabel={workspaceCopy.viewAll as string} testId="workspace-overview-links">{@render linksBody()}</HomeSection>
{:else}
<OverviewSection
  class={className}
  href="/catalog/links"
  testId="workspace-overview-links"
  title={title ?? workspaceCopy.linkHub.title}
  viewAllHref="/catalog/links"
  viewAllLabel={workspaceCopy.viewAll as string}
  viewAllVisible={Boolean(title) || links.length > previewLimit}
>
  {@render linksBody()}
</OverviewSection>
{/if}
