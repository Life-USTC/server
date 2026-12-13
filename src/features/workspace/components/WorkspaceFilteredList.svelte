<script lang="ts">
import { onMount, type Snippet, tick } from "svelte";
import ActiveFilters from "#lib/components/ActiveFilters.svelte";
import FilterActions from "#lib/components/FilterActions.svelte";
import FilterSubmit from "#lib/components/FilterSubmit.svelte";
import FilterToolbar from "#lib/components/FilterToolbar.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import type { TableFilterField } from "@/lib/table-filters";
import type { WorkspaceCommonCopy } from "../lib/workspace-controller-types";
import {
  invalidWorkspaceRange,
  withoutWorkspaceFilter,
  workspaceFilterChips,
} from "../lib/workspace-filter-state";

let {
  id,
  fields,
  copy,
  applied = $bindable(),
  searchField,
  rangeHint,
  results,
}: {
  id: string;
  fields: TableFilterField[];
  copy: WorkspaceCommonCopy;
  applied: Record<string, string>;
  searchField?: { name: string; label: string; hint: string };
  rangeHint?: string;
  results: Snippet<[reset: () => void]>;
} = $props();

let pending = $state<Record<string, string> | null>(null);
let search = $state<HTMLInputElement | null>(null);
let open = $state(false);
let ready = $state(false);
let submitted = $state(false);

const searchKey = $derived(searchField?.name ?? "title");
const draft = $derived(pending ?? applied);
const conditions = $derived(fields.filter((field) => field.name !== searchKey));
const active = $derived(workspaceFilterChips(fields, applied, copy, remove));
const invalid = $derived(invalidWorkspaceRange(conditions, draft));

onMount(() => {
  ready = true;
});

function change(patch: Record<string, string>) {
  pending = { ...draft, ...patch };
}

async function apply(event: SubmitEvent) {
  event.preventDefault();
  if (invalid) {
    submitted = true;
    open = true;
    const target =
      draft[invalid.name] && !draft[`${invalid.name}Max`] ? "-maximum" : "";
    const fieldId = `${id}-${invalid.name}${target}`;
    await tick();
    document.getElementById(fieldId)?.focus();
    return;
  }
  applied = draft;
  pending = null;
  submitted = false;
  open = false;
}

function remove(name: string) {
  if (pending) pending = withoutWorkspaceFilter(pending, name);
  applied = withoutWorkspaceFilter(applied, name);
  search?.focus();
}

function reset() {
  submitted = false;
  pending = null;
  applied = {};
  if (!open) search?.focus();
  open = false;
}
</script>

<div class="grid min-w-0 gap-3" data-slot="workspace-task-filter-toolbar">
  <form {id} onsubmit={apply} data-slot="table-filter-apply">
    <FilterToolbar filterTitle={copy.taskFilters.more} closeLabel={copy.close} bind:open disabled={!ready} advancedBeforeActions>
      {#snippet primary()}
        <SearchField
          id={`${id}-search`}
          bind:ref={search}
          label={searchField?.label ?? copy.taskFilters.search}
          placeholder={searchField?.hint ?? copy.taskFilters.search}
          value={draft[searchKey] ?? ""}
          oninput={(event) => change({ [searchKey]: event.currentTarget.value })}
          disabled={!ready}
        />
      {/snippet}
      {#snippet advanced()}
        <TableFilterFields
          stackOperators
          fields={conditions}
          values={draft}
          onchange={change}
          labels={copy.tableFilters}
          idPrefix={id}
          invalidField={submitted ? invalid?.name : undefined}
          formId={id}
        />
      {/snippet}
      {#snippet advancedFooter()}
        {#if submitted && invalid}
          <p role="alert" id={`${id}-${invalid.name}-error`} class="mb-2 text-sm text-destructive">
            {invalid.label} · {rangeHint ?? copy.taskFilters.dateRangeHint}
          </p>
        {/if}
        <FilterActions
          form={id}
          applyLabel={copy.applyFilters}
          resetLabel={copy.taskFilters.reset}
          onreset={reset}
        />
      {/snippet}
      {#snippet actions()}
        <FilterSubmit label={copy.applyFilters} shortLabel={copy.applyShort} disabled={!ready} />
      {/snippet}
    </FilterToolbar>
  </form>
  <ActiveFilters
    items={active}
    ariaLabel={copy.taskFilters.applied}
    clearLabel={copy.taskFilters.remove}
    disabled={!ready}
  />
</div>

{@render results(reset)}
