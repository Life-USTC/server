<script lang="ts">
import { type Snippet } from "svelte";
import type { createFilterDraft } from "@/lib/navigation/filter-draft.svelte";
import { filterEntries, type TableFilterField } from "@/lib/table-filters";
import { afterNavigate } from "$app/navigation";
import { page } from "$app/state";
import ActiveFilters, { type ActiveFilter } from "./ActiveFilters.svelte";
import FilterDialog from "./FilterDialog.svelte";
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
  range,
  children,
}: {
  formId: string;
  clearHref: string;
  draft: ReturnType<typeof createFilterDraft>;
  activeFilters: ActiveFilter[];
  filterTitle: string;
  searchLabel: string;
  searchPlaceholder: string;
  commonLabels: { clear: string };
  entries?: [string, string][];
  range?: { invalid?: TableFilterField; hint: string };
  children: Snippet;
} = $props();

let open = $state(false);

let search = $state<HTMLInputElement | null>(null);

function submit(event: SubmitEvent) {
  if (range?.invalid) {
    event.preventDefault();
    return;
  }
  draft.submit(event);
}
const visibleFilters = $derived(
  activeFilters.filter(
    (filter) =>
      clearHref !== "/catalog/sections" ||
      !page.url.searchParams.has("search") ||
      page.url.searchParams.get("search") !== draft.values.search ||
      new URL(filter.href, page.url.href).searchParams.has("search"),
  ),
);
function remove(event: MouseEvent, href: string) {
  const next = new URL(href, page.url.origin);
  const removed = [...page.url.searchParams.keys()].filter(
    (key) => !next.searchParams.has(key),
  );
  draft.remove(event, removed);
}
afterNavigate(({ type, to }) => {
  if (type === "link" && to && to.url.pathname + to.url.search === clearHref) {
    open = false;
    search?.focus({ preventScroll: true });
  }
});
</script>

<div class="@container/filters grid w-full min-w-0 gap-3" data-slot="table-filter-toolbar">
  <div class="flex min-w-0 items-center gap-1.5 sm:gap-2 @max-[16rem]/filters:flex-wrap">
    <form
      id={formId}
      action={clearHref}
      method="get"
      onsubmit={submit}
      use:draft.autoSubmit
      data-sveltekit-reset="false" data-sveltekit-replacestate
      class="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 @max-[16rem]/filters:flex-wrap @max-[16rem]/filters:basis-full @max-[16rem]/filters:[&>[data-slot=search-field]]:basis-full"
      data-slot="table-filter-apply"
    >
      <SearchField
        bind:ref={search}
        id={formId + "-search"}
        name="search"
        label={searchLabel}
        placeholder={searchPlaceholder}
        bind:value={() => draft.values.search ?? "", (search) => draft.update({ search })}
      />
      {#each entries ?? filterEntries(draft.values) as [name, value] (`${name}:${value}`)}
        {#if name !== "search"}<input type="hidden" {name} {value} />{/if}
      {/each}
    </form>
    <FilterDialog title={filterTitle} bind:open count={visibleFilters.length}>
      {@render children()}
      {#if range?.invalid}
        <p role="alert" class="mt-3 text-sm text-destructive">{range.invalid.label} · {range.hint}</p>
      {/if}
      {#snippet actions()}
        <Button variant="outline" href={clearHref}>{commonLabels.clear}</Button>
      {/snippet}
    </FilterDialog>
  </div>
  {#if activeFilters.length && !visibleFilters.length}
    <a href={clearHref} class="justify-self-start text-sm text-primary-text hover:underline">{commonLabels.clear}</a>
  {:else if visibleFilters.length}
    <ActiveFilters onremove={remove} items={visibleFilters} ariaLabel={filterTitle} {clearHref} clearLabel={commonLabels.clear} />
  {/if}
</div>
