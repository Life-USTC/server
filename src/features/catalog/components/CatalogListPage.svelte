<script lang="ts">
import type { Snippet } from "svelte";
import BrowseFilters from "#lib/components/BrowseFilters.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import { getShellCopy } from "#lib/components/shell/app-shell-actions.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import type {
  EndlessScrollLabels,
  EndlessScrollState,
} from "@/lib/navigation/endless-list.svelte";
import type { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { invalidTableRange } from "@/lib/table-filters";
import { page } from "$app/state";
import {
  catalogTableFilterValues,
  isCatalogListPath,
} from "../lib/catalog-list-query";
import CatalogColumnFilter from "./CatalogColumnFilter.svelte";
import type { CatalogColumnFilterProps } from "./catalog-column-filters";
import DirectoryViews from "./DirectoryViews.svelte";

let {
  title,
  sourceLabels,
  endless,
  commonLabels,
  draft,
  activeFilters,
  clearHref,
  filterTitle,
  searchLabel,
  searchPlaceholder,
  formId,
  tools,
  grouped = false,
  extraFilters,
  columnFilters,
  children,
}: {
  title: string;
  sourceLabels?: string[];
  endless: EndlessScrollState;
  commonLabels: {
    clear: string;
    sortLabel: string;
    applyFilters: string;
    applyShort: string;
    endlessScroll: EndlessScrollLabels;
  };
  draft: ReturnType<typeof createFilterDraft>;
  activeFilters: { href: string; label: string }[];
  clearHref: string;
  filterTitle: string;
  searchLabel: string;
  searchPlaceholder: string;
  formId: string;
  tools?: Snippet;
  grouped?: boolean;
  extraFilters?: Snippet;
  columnFilters: Record<string, CatalogColumnFilterProps>;
  children: Snippet;
} = $props();
const shell = getShellCopy();
const reset = $derived.by(() => {
  const query = new URLSearchParams();
  for (const [key, value] of page.url.searchParams) {
    if (key === "list" || key === "groupBy" || key.startsWith("sections."))
      query.set(key, value);
  }
  return query.size ? `${clearHref}?${query}` : clearHref;
});
const range = $derived({
  invalid: invalidTableRange(
    Object.values(columnFilters).flatMap((column) => column.fields ?? []),
    draft.values,
  ),
  hint: shell().shell.directory.rangeHint,
});
const sortable = $derived(
  Object.values(columnFilters).flatMap(({ label, sorting }) =>
    sorting ? [{ ...sorting, label }] : [],
  ),
);

function changeSort(sort: string) {
  draft.update({ sort, order: sort ? draft.values.order || "asc" : "" });
}
</script>

{#snippet pagination()}
  <EndlessScroll state={endless} labels={commonLabels.endlessScroll} />
{/snippet}

<CollectionPage {title} footer={!grouped && endless.hasMore ? pagination : undefined}>
  {#snippet before()}
    {#if isCatalogListPath(page.url.pathname)}<DirectoryViews {sourceLabels} filters={catalogTableFilterValues(page.url.pathname,new URLSearchParams(page.url.search))} />{/if}
    {@render tools?.()}
  {/snippet}
  {#snippet toolbar()}
    <BrowseFilters
      {formId}
      clearHref={reset} {range}
      {draft}
      {activeFilters}
      {filterTitle}
      {searchLabel}
      {searchPlaceholder}
      {commonLabels}
    >
      <div class="grid gap-5">
        {#if sortable.length}
          {@const sorting = sortable[0]}
          <div class="grid gap-2">
            <label for={formId + "-sort"}>{commonLabels.sortLabel}</label>
            <NativeSelect.Root
              class="w-full"
              id={formId + "-sort"}
              value={draft.values.sort ?? ""}
              onchange={(event) => changeSort(event.currentTarget.value)}
            >
              <option value="">{sorting.default}</option>
              {#each sortable as column (column.key)}
                <option value={column.key}>{column.label}</option>
              {/each}
            </NativeSelect.Root>
            {#if draft.values.sort}
              <ToggleGroup.Root
                required
                spacing={1}
                class="rounded-lg bg-muted p-1"
                aria-label={commonLabels.sortLabel}
                value={draft.values.order || "asc"}
                onValueChange={(order) => draft.update({ order })}
              >
                <ToggleGroup.Item class="rounded-md font-normal" value="asc">{sorting.ascending}</ToggleGroup.Item>
                <ToggleGroup.Item class="rounded-md font-normal" value="desc">{sorting.descending}</ToggleGroup.Item>
              </ToggleGroup.Root>
            {/if}
          </div>
        {/if}
        {#each Object.entries(columnFilters) as [key, column] (key)}
          <CatalogColumnFilter {...column} sorting={undefined} inline idPrefix={formId + "-dialog-" + key} />
        {/each}
      </div>
      {#if extraFilters}{@render extraFilters()}{/if}
    </BrowseFilters>
  {/snippet}
  {@render children()}
</CollectionPage>
