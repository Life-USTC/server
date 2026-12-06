<script lang="ts">
import TableColumnHeader from "#lib/components/TableColumnHeader.svelte";
import TableFilterFields from "#lib/components/TableFilterFields.svelte";
import type { AppPageCopy } from "@/lib/shell/page-copy";
import type { TableFilterField } from "@/lib/table-filters";

let {
  copy,
  fields,
  values,
  applied,
  onchange,
  prefix,
  label,
  formId,
  deferOrganizers = false,
}: {
  copy: AppPageCopy;
  fields: TableFilterField[];
  values: Record<string, string>;
  applied: Record<string, string>;
  onchange: (patch: Record<string, string>) => void;
  prefix: string;
  label: string;
  formId: string;
  deferOrganizers?: boolean;
} = $props();
let open = $state(false);
type OrganizerOption = { id: string; name: string };
let pending = $state.raw<Promise<OrganizerOption[]> | null>(null);

async function loadOptions(): Promise<OrganizerOption[]> {
  const response = await fetch("/_internal/catalog/young-organizer-options", {
    credentials: "omit",
  });
  if (!response.ok) throw new Error("Unable to load organizers");
  return response.json();
}

function setOpen(value: boolean) {
  open = value;
  if (open && deferOrganizers && !pending) pending = loadOptions();
}
</script>

{#snippet renderFields(filterFields: TableFilterField[])}
  <TableFilterFields fields={filterFields} {values} {onchange} labels={copy.common.tableFilters} idPrefix={prefix} {formId} />
{/snippet}

<TableColumnHeader bind:open={() => open, setOpen} {label} active={fields.some((field) => Boolean(applied[field.name]))}>
  {#if deferOrganizers && pending}
    {#await pending}
      <p>{copy.common.loading}</p>
    {:then rows}
      {@const options = rows.map(({ id, name }) => ({ value: id, label: name }))}
      {@render renderFields(fields.map((field) => field.name === "organizerId" ? { ...field, options } : field))}
    {:catch}
      <button type="button" onclick={() => pending = loadOptions()}>{copy.comments.retry}</button>
    {/await}
  {:else}
    {@render renderFields(fields)}
  {/if}
</TableColumnHeader>
