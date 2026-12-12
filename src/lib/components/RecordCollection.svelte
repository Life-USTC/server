<script lang="ts" generics="Row">
import type { Snippet } from "svelte";
import CollectionListShell from "./CollectionListShell.svelte";
import CollectionTableShell from "./CollectionTableShell.svelte";
import ResponsiveCollection from "./ResponsiveCollection.svelte";
import * as Item from "./ui/item/index.js";
import Table from "./ui/table/table.svelte";

let {
  rows,
  rowKey,
  label,
  columns,
  tableClass,
  mobileHeader,
  card,
  header,
  cells,
  empty,
}: {
  rows: readonly Row[];
  rowKey: (row: Row) => string | number;
  label: string;
  columns: number;
  tableClass?: string;
  mobileHeader?: Snippet;
  card: Snippet<[Row]>;
  header: Snippet;
  cells: Snippet<[Row]>;
  empty: Snippet;
} = $props();
</script>

<ResponsiveCollection>
  {#snippet mobile()}
    {#if mobileHeader}
      <div class="mb-3 flex flex-wrap items-center gap-2" data-slot="collection-header">
        {@render mobileHeader()}
      </div>
    {/if}
    {#if rows.length}
      <CollectionListShell>
        <Item.Group rows role="list" aria-label={label}>
          {#each rows as row (rowKey(row))}
            <div role="listitem" class="relative">
              {@render card(row)}
            </div>
          {/each}
        </Item.Group>
      </CollectionListShell>
    {:else}
      {@render empty()}
    {/if}
  {/snippet}
  {#snippet desktop()}
    <CollectionTableShell {label}>
      <Table class={tableClass}>
        <caption class="sr-only">{label}</caption>
        {@render header()}
        <tbody>
          {#each rows as row (rowKey(row))}
            <tr class="group">{@render cells(row)}</tr>
          {:else}
            <tr><td colspan={columns}>{@render empty()}</td></tr>
          {/each}
        </tbody>
      </Table>
    </CollectionTableShell>
  {/snippet}
</ResponsiveCollection>
