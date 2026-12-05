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
let pending = $state<Promise<Array<{ id: string; name: string }>> | null>(null);
async function loadOptions() {
  const response = await fetch("/_internal/catalog/young-organizer-options");
  if (!response.ok) throw new Error("Unable to load organizers");
  return response.json();
}
$effect(() => {
  if (open && deferOrganizers && !pending) pending = loadOptions();
  if (!deferOrganizers) pending = null;
});
</script>

<TableColumnHeader bind:open {label} active={fields.some((field) => Boolean(applied[field.name]))}>
  {#if deferOrganizers && pending}
    {#await pending}
      <p>{copy.common.loading}</p>
    {:then rows}
      <TableFilterFields fields={fields.map(field => ({...field, options: rows.map(row => ({value: row.id, label: row.name}))}))} {values} {onchange} labels={copy.common.tableFilters} idPrefix={prefix} {formId} />
    {:catch}
      <button type="button" onclick={() => pending = loadOptions()}>{copy.comments.retry}</button>
    {/await}
  {:else}
  <TableFilterFields {fields} {values} {onchange} labels={copy.common.tableFilters} idPrefix={prefix} {formId} />
  {/if}
</TableColumnHeader>
