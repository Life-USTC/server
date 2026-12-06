<script lang="ts">
import type { Snippet } from "svelte";
import ActiveFilters from "#lib/components/ActiveFilters.svelte";
import CollectionPage from "#lib/components/CollectionPage.svelte";
import EndlessScroll from "#lib/components/EndlessScroll.svelte";
import FilterDialog from "#lib/components/FilterDialog.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import * as NativeSelect from "#lib/components/ui/native-select/index.js";
import * as ToggleGroup from "#lib/components/ui/toggle-group/index.js";
import DemoNotice from "@/features/demo/components/DemoNotice.svelte";
import type { DemoView } from "@/features/demo/lib/demo-types";
import type {
  EndlessScrollLabels,
  EndlessScrollState,
} from "@/lib/navigation/endless-list.svelte";
import type { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import CatalogColumnFilter from "./CatalogColumnFilter.svelte";
import type { CatalogColumnFilterProps } from "./catalog-column-filters";

let {
  title,
  demo,
  locale,
  endless,
  commonLabels,
  draft,
  activeFilters,
  clearHref,
  filterTitle,
  searchLabel,
  searchPlaceholder,
  formId,
  extraFilters,
  columnFilters,
  children,
}: {
  title: string;
  demo?: DemoView | null;
  locale: string;
  endless: EndlessScrollState;
  commonLabels: {
    clear: string;
    sortLabel: string;
    applyFilters: string;
    endlessScroll: EndlessScrollLabels;
  };
  draft: ReturnType<typeof createFilterDraft>;
  activeFilters: { href: string; label: string }[];
  clearHref: string;
  filterTitle: string;
  searchLabel: string;
  searchPlaceholder: string;
  formId: string;
  extraFilters?: Snippet;
  columnFilters: Record<string, CatalogColumnFilterProps>;
  children: Snippet;
} = $props();
let filterOpen = $state(false);
const sortable = $derived(
  Object.values(columnFilters).filter((column) => column.sorting),
);
</script>

{#if demo}<DemoNotice {demo} {locale} />{/if}

{#snippet pagination()}
  <EndlessScroll state={endless} labels={commonLabels.endlessScroll} />
{/snippet}

<CollectionPage {title} footer={endless.hasMore ? pagination : undefined}>
  {#snippet toolbar()}
    <div class="grid w-full min-w-0 gap-3" data-slot="table-filter-toolbar">
      <div class="flex min-w-0 items-center gap-2">
      <form id={formId} action={clearHref} method="get" onsubmit={(event) => { draft.submit(event); filterOpen = false; }} class="flex min-w-0 flex-1 items-center gap-2">
        <SearchField id={formId + "-search"} name="search" label={searchLabel} placeholder={searchPlaceholder} bind:value={() => draft.values.search ?? "", (value) => draft.update({ search: value })} />
        {#each Object.entries(draft.values) as [name, value]}
          {#if name !== "search" && name !== "page" && value}<input type="hidden" {name} {value} />{/if}
        {/each}
        <Button type="submit">{commonLabels.applyFilters}</Button>
      </form>
      <div class="shrink-0"><FilterDialog title={filterTitle} bind:open={filterOpen} count={activeFilters.length}>
        <div class="grid gap-5">
          {#if sortable.length}
            {@const sorting = sortable[0].sorting!}
            <div class="grid gap-2">
              <label for={formId + "-sort"}>{commonLabels.sortLabel}</label>
              <NativeSelect.Root class="w-full" id={formId + "-sort"} value={draft.values.sort ?? ""} onchange={(event) => draft.update({ sort: event.currentTarget.value, order: event.currentTarget.value ? draft.values.order || "asc" : "" })}>
                <option value="">{sorting.default}</option>
                {#each sortable as column}<option value={column.sorting?.key}>{column.label}</option>{/each}
              </NativeSelect.Root>
              {#if draft.values.sort}
                <ToggleGroup.Root required spacing={1} class="rounded-lg bg-muted p-1" aria-label={commonLabels.sortLabel} value={draft.values.order || "asc"} onValueChange={(order) => draft.update({order})}>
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
        {#snippet actions()}
          <Button variant="outline" href={clearHref}>{commonLabels.clear}</Button>
          <Button type="submit" form={formId}>{commonLabels.applyFilters}</Button>
        {/snippet}
      </FilterDialog></div>
      </div>
      <div class="hidden md:block"><ActiveFilters items={activeFilters} ariaLabel={filterTitle} {clearHref} clearLabel={commonLabels.clear} /></div>
    </div>
  {/snippet}
  {@render children()}
</CollectionPage>
