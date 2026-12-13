<script lang="ts">
import { onMount } from "svelte";
import ActiveFilters from "#lib/components/ActiveFilters.svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import FilterActions from "#lib/components/FilterActions.svelte";
import FilterToolbar from "#lib/components/FilterToolbar.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import type { WorkspaceRootCopy } from "@/features/workspace/lib/workspace-controller-types";
import {
  withoutWorkspaceFilter,
  workspaceFilterChips,
} from "@/features/workspace/lib/workspace-filter-state";
import type { TableFilterField } from "@/lib/table-filters";

let {
  copy,
  fields,
  applied = $bindable(),
  empty,
}: {
  copy: WorkspaceRootCopy;
  fields: TableFilterField[];
  applied: Record<string, string>;
  empty: boolean;
} = $props();

const { common, subscriptions } = $derived(copy);
const extraFields = $derived(fields.filter((field) => field.name !== "course"));
const active = $derived(workspaceFilterChips(fields, applied, common, remove));
let draft = $state<Record<string, string>>({});
let search = $state<HTMLInputElement | null>(null);
let open = $state(false);
let ready = $state(false);
let showRangeError = $state(false);
const invalidRange = $derived(
  draft.creditsOp === "between" &&
    Boolean(draft.credits || draft.creditsMax) &&
    (!draft.credits ||
      !draft.creditsMax ||
      Number(draft.credits) > Number(draft.creditsMax)),
);

onMount(() => {
  ready = true;
});

function change(patch: Record<string, string>) {
  draft = { ...draft, ...patch };
}
function apply(event: SubmitEvent) {
  event.preventDefault();
  showRangeError = invalidRange;
  if (invalidRange) {
    open = true;
    return;
  }
  applied = { ...draft };
  open = false;
}
function remove(name: string) {
  if (name === "credits") showRangeError = false;
  draft = withoutWorkspaceFilter(draft, name);
  applied = withoutWorkspaceFilter(applied, name);
  search?.focus();
}
function reset() {
  showRangeError = false;
  draft = {};
  applied = {};
  if (!open) search?.focus();
  open = false;
}
</script>

<form id="subscriptions-filters" onsubmit={apply} data-slot="table-filter-apply">
  <FilterToolbar filterTitle={common.taskFilters.more} bind:open disabled={!ready} advancedBeforeActions>
    {#snippet primary()}
      <SearchField
        id="subscriptions-search"
        bind:ref={search}
        label={subscriptions.search}
        placeholder={subscriptions.searchHint}
        value={draft.course ?? ""}
        oninput={(event) => change({ course: event.currentTarget.value })}
        disabled={!ready}
      />
    {/snippet}
    {#snippet advanced()}
      <TableFilterFields
        stackOperators
        fields={extraFields}
        values={draft}
        onchange={change}
        labels={common.tableFilters}
        idPrefix="subscriptions"
        formId="subscriptions-filters"
      />
    {/snippet}
    {#snippet advancedFooter()}
      {#if showRangeError && invalidRange}
        <p role="alert" class="mb-2 text-sm text-destructive">{subscriptions.rangeHint}</p>
      {/if}
      <FilterActions
        form="subscriptions-filters"
        applyLabel={common.applyFilters}
        resetLabel={common.taskFilters.reset}
        onreset={reset}
      />
    {/snippet}
    {#snippet actions()}
      <Button type="submit" disabled={!ready} aria-label={common.applyFilters} class="max-sm:px-3">
        <span class="sm:hidden">{subscriptions.applyShort}</span>
        <span class="max-sm:hidden">{common.applyFilters}</span>
      </Button>
    {/snippet}
  </FilterToolbar>
</form>
<ActiveFilters items={active} ariaLabel={common.taskFilters.applied} clearLabel={common.taskFilters.remove} />
{#if empty}
  <CollectionEmpty variant="filter-clear" title={subscriptions.noMatches} description={subscriptions.filterHint} clearFilterLabel={common.clearFilters} onClearFilter={reset} />
{/if}
