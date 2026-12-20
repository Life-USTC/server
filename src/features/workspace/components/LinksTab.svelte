<script lang="ts">
import LayoutGridIcon from "@lucide/svelte/icons/layout-grid";
import ListIcon from "@lucide/svelte/icons/list";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/svelte/segmented-control";
import { onMount } from "svelte";
import EmptyState from "#lib/components/EmptyState.svelte";
import FilterActions from "#lib/components/FilterActions.svelte";
import FilterDialog from "#lib/components/FilterDialog.svelte";
import FilterSubmit from "#lib/components/FilterSubmit.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { cn } from "#lib/utils.js";
import { groupCatalogLinks } from "@/features/catalog-links/lib/catalog-link-search";
import type { LinkPins } from "@/features/workspace/lib/link-pins.svelte";
import type {
  WorkspaceCommonCopy,
  WorkspaceCopy,
  WorkspaceOverviewLinkItem,
} from "@/features/workspace/lib/workspace-controller-types";
import {
  getLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import { directoryHref } from "@/lib/navigation/directory";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { filterLinkGroups, linkTableFields } from "../lib/link-table-filters";
import CatalogLinkVisitAction from "./CatalogLinkVisitAction.svelte";
import LinkPinFeedback from "./LinkPinFeedback.svelte";
import LinksTabList from "./LinksTabList.svelte";
import LinksTabPinButton from "./LinksTabPinButton.svelte";

let {
  common,
  workspaceCopy,
  links,
  pins,
}: {
  common: Pick<
    WorkspaceCommonCopy,
    "tableFilters" | "applyFilters" | "applyShort" | "filterTitle" | "clear"
  >;
  workspaceCopy: { linkHub: WorkspaceCopy["linkHub"] & { reload: string } };
  links: WorkspaceOverviewLinkItem[];
  pins?: LinkPins;
} = $props();

const viewStorageKey = "life-ustc-catalog-links-view";
const viewItemClass =
  "button-touch-target inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-checked:bg-background data-checked:text-foreground data-checked:shadow-xs @max-[13rem]/links:flex-1 @max-[13rem]/links:justify-center @max-[13rem]/links:px-1 @max-[13rem]/links:[&>svg]:hidden";
let view = $state<"grid" | "list">("grid");
const current = $derived(page.shallow?.url ?? page.url);
const pinnedOnly = $derived(current.searchParams.get("list") === "pinned");
let filterOpen = $state(false);
const personal = $derived(Boolean(pins));
const filterFields = $derived(
  linkTableFields(workspaceCopy.linkHub, common.tableFilters, personal),
);
const fields = $derived([...filterFields.columns, ...filterFields.extras]);
const keys = $derived([
  "search",
  ...fields.flatMap(({ name, type }) =>
    type === "number" ? [name, `${name}Op`, `${name}Max`] : [name],
  ),
]);
// Loading personal column definitions must not discard a draft in progress.
const query = $derived(current.search);
const applied = $derived(Object.fromEntries(new URLSearchParams(query)));
let draft = $derived({ ...applied });
const visibleLinks = $derived(pins?.apply(links) ?? links);
const groups = $derived(
  groupCatalogLinks(
    pinnedOnly
      ? visibleLinks.filter((link) => pins && link.isPinned)
      : visibleLinks,
    applied.search ?? "",
    workspaceCopy.linkHub.groups,
  ),
);
const filteredGroups = $derived(filterLinkGroups(groups, fields, applied));

const hiddenFailure = $derived.by(() => {
  const failed = pins?.failed;
  return (
    failed &&
    !filteredGroups.some(({ links }) =>
      links.some((link) => link.slug === failed),
    )
  );
});

function change(patch: Record<string, string>) {
  draft = { ...draft, ...patch };
}

function navigate(values: Record<string, string>) {
  const next = directoryHref(
    current,
    Object.fromEntries(keys.map((key) => [key, values[key] ?? null])),
  );
  // Filtering the already-loaded list must preserve an open pin error and viewer.
  void goto(next, { shallow: true, state: page.state });
  filterOpen = false;
}

function apply(event: SubmitEvent) {
  event.preventDefault();
  navigate(draft);
}

function reset() {
  draft = {};
  navigate({});
}

function changeView(value: string | null) {
  if (value !== "grid" && value !== "list") return;
  view = value;
  setLocalStorageItem(viewStorageKey, value);
}

onMount(() => {
  if (getLocalStorageItem(viewStorageKey) === "list") view = "list";
});
</script>

{#snippet pin(link: WorkspaceOverviewLinkItem)}
  {#if pins}
    <LinksTabPinButton {link} {pins} {workspaceCopy} />
  {/if}
{/snippet}

{#snippet feedback(link: WorkspaceOverviewLinkItem)}
  {#if pins?.failed === link.slug}
    <LinkPinFeedback copy={workspaceCopy.linkHub} stale={pins.stale} />
  {/if}
{/snippet}

{#snippet visit(link: WorkspaceOverviewLinkItem, compact = false)}
  <li class="@container/site relative grid min-w-0 scroll-my-24 grid-cols-1 grid-rows-[1fr_auto]" data-catalog-link-slug={link.slug} tabindex="-1">
    <CatalogLinkVisitAction {link} {compact} pinnable={personal} />
    {#if personal}
      <div class="absolute end-2 top-2">
        {@render pin(link)}
      </div>
    {/if}
    {@render feedback(link)}
  </li>
{/snippet}

{#snippet directory(compact: boolean)}
  <div
    data-slot={compact ? "catalog-link-list" : "catalog-link-grid"}
    class={cn("grid grid-cols-1", compact ? "gap-4" : "gap-6")}
  >
    {#each filteredGroups as entry (entry.group)}
      <section class="grid grid-cols-1 gap-2">
        <h2 class="text-base font-semibold [overflow-wrap:anywhere]">{entry.label}</h2>
        <ul class={compact
          ? "divide-y divide-border overflow-hidden rounded-xl border border-border"
          : "grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3"}
        >
          {#each entry.links as link (link.slug)}
            {@render visit(link, compact)}
          {/each}
        </ul>
      </section>
    {:else}
      <EmptyState variant="start" title={workspaceCopy.linkHub.empty} />
    {/each}
  </div>
{/snippet}

<section class="@container/links grid min-w-0 grid-cols-1 gap-4">
  <div class="flex min-w-0 flex-col gap-3 @min-[36rem]/links:flex-row @min-[36rem]/links:items-center" data-slot="table-filter-toolbar">
    <div class="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 max-sm:gap-1.5 @max-[20rem]/links:grid-cols-[minmax(0,1fr)_auto]">
      <form id="links-filters" onsubmit={apply} class="min-w-0 @max-[20rem]/links:col-span-full">
        <SearchField
          id="catalog-link-search"
          label={workspaceCopy.linkHub.searchLabel}
          placeholder={workspaceCopy.linkHub.searchPlaceholder}
          value={draft.search ?? ""}
          oninput={(event) => change({ search: event.currentTarget.value })}
        />
      </form>
      <FilterSubmit form="links-filters" label={common.applyFilters} shortLabel={common.applyShort} />
      <FilterDialog
        title={common.filterTitle}
        bind:open={filterOpen}
        count={fields.filter(field => Boolean(applied[field.name])).length}
      >
        <div><TableFilterFields fields={filterFields.columns} values={draft} onchange={change} labels={common.tableFilters} idPrefix="links-dialog-columns" formId="links-filters" /></div>
        <TableFilterFields fields={filterFields.extras} values={draft} onchange={change} labels={common.tableFilters} idPrefix="links-dialog-extras" formId="links-filters" />
        {#snippet actions()}
          <FilterActions form="links-filters" applyLabel={common.applyFilters} resetLabel={common.clear} onreset={reset} />
        {/snippet}
      </FilterDialog>
    </div>
    <SegmentedControl
      required
      class="inline-flex w-fit max-w-full shrink-0 items-center gap-1 rounded-full border border-border bg-muted p-1 @max-[13rem]/links:w-full"
      aria-label={workspaceCopy.linkHub.viewMode}
      value={view}
      onValueChange={changeView}
    >
      <SegmentedControlItem value="grid" class={viewItemClass}>
        <LayoutGridIcon class="size-4 shrink-0" aria-hidden="true" />
        {workspaceCopy.linkHub.gridView}
      </SegmentedControlItem>
      <SegmentedControlItem value="list" class={viewItemClass}>
        <ListIcon class="size-4 shrink-0" aria-hidden="true" />
        {workspaceCopy.linkHub.listView}
      </SegmentedControlItem>
    </SegmentedControl>
  </div>
  {#if pins && hiddenFailure}
    <LinkPinFeedback copy={workspaceCopy.linkHub} stale={pins.stale} />
  {/if}
  {#if view === "grid"}
    {@render directory(false)}
  {:else}
    <ResponsiveCollection workspace={personal}>
      {#snippet mobile()}
        {@render directory(true)}
      {/snippet}
      {#snippet desktop()}
        <LinksTabList
          colName={workspaceCopy.linkHub.colName}
          colDescription={workspaceCopy.linkHub.colDescription}
          colActions={workspaceCopy.linkHub.colActions}
          emptyLabel={workspaceCopy.linkHub.empty}
          actions={personal ? pin : undefined}
          {feedback}
          groups={filteredGroups}
          fields={filterFields.columns}
          values={draft}
          onchange={change}
          filterLabels={common.tableFilters}
        />
      {/snippet}
    </ResponsiveCollection>
  {/if}

  <p class="text-muted-foreground text-xs">
    {workspaceCopy.linkHub.credit}
    <Button
      class="h-auto max-w-full whitespace-normal p-0 text-xs [overflow-wrap:anywhere] md:p-0 md:text-xs"
      href="https://github.com/SmartHypercube/ustclife"
      rel="noreferrer"
      target="_blank"
      variant="link"
    >
      SmartHypercube/ustclife
    </Button>{workspaceCopy.linkHub.creditSuffix}
  </p>
</section>
