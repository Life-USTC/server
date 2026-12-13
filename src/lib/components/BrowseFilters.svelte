<script lang="ts">
import type { Snippet } from "svelte";
import type { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { filterEntries } from "@/lib/table-filters";
import ActiveFilters, { type ActiveFilter } from "./ActiveFilters.svelte";
import FilterDialog from "./FilterDialog.svelte";
import FilterSubmit from "./FilterSubmit.svelte";
import SearchField from "./SearchField.svelte";
import { Button } from "./ui/button/index.js";

let {
  formId,
  clearHref,
  draft,
  activeFilters,
  filterTitle,
  searchLabel,
  searchPlaceholder,
  commonLabels,
  entries,
  children,
}: {
  formId: string;
  clearHref: string;
  draft: ReturnType<typeof createFilterDraft>;
  activeFilters: ActiveFilter[];
  filterTitle: string;
  searchLabel: string;
  searchPlaceholder: string;
  commonLabels: { applyFilters: string; applyShort: string; clear: string };
  entries?: [string, string][];
  children: Snippet;
} = $props();

let open = $state(false);

function submit(event: SubmitEvent) {
  draft.submit(event);
  open = false;
}
</script>

<div class="grid w-full min-w-0 gap-3" data-slot="table-filter-toolbar">
  <div class="flex min-w-0 items-center gap-1.5 sm:gap-2">
    <form
      id={formId}
      action={clearHref}
      method="get"
      onsubmit={submit}
      class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2"
      data-slot="table-filter-apply"
    >
      <SearchField
        id={formId + "-search"}
        name="search"
        label={searchLabel}
        placeholder={searchPlaceholder}
        bind:value={() => draft.values.search ?? "", (search) => draft.update({ search })}
      />
      {#each entries ?? filterEntries(draft.values) as [name, value] (`${name}:${value}`)}
        {#if name !== "search"}<input type="hidden" {name} {value} />{/if}
      {/each}
      <FilterSubmit label={commonLabels.applyFilters} shortLabel={commonLabels.applyShort} />
    </form>
    <FilterDialog title={filterTitle} bind:open count={activeFilters.length}>
      {@render children()}
      {#snippet actions()}
        <Button variant="outline" href={clearHref}>{commonLabels.clear}</Button>
        <Button type="submit" form={formId}>{commonLabels.applyFilters}</Button>
      {/snippet}
    </FilterDialog>
  </div>
  {#if activeFilters.length}
    <ActiveFilters items={activeFilters} ariaLabel={filterTitle} {clearHref} clearLabel={commonLabels.clear} />
  {/if}
</div>
