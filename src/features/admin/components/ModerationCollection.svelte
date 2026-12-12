<script lang="ts" generics="T extends { id: string | number }">
import type { Snippet } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import MobileListCard from "#lib/components/MobileListCard.svelte";
import RecordCollection from "#lib/components/RecordCollection.svelte";
import type {
  AdminModerationFilterControls,
  AdminModerationFilterKind,
} from "./admin-moderation-page-types";

let {
  fields,
  filterControls,
  items,
  label,
  emptyDescription,
  card: cardContent,
  columns,
  actionsLabel,
  tableClass,
  cells,
}: {
  fields: AdminModerationFilterKind[];
  filterControls: AdminModerationFilterControls;
  items: T[];
  label: string;
  emptyDescription: string;
  card: Snippet<[T]>;
  columns: [AdminModerationFilterKind, number][];
  actionsLabel: string;
  tableClass: string;
  cells: Snippet<[T]>;
} = $props();
</script>

<RecordCollection
  rows={items}
  rowKey={(item) => item.id}
  {label}
  columns={columns.length + 1}
  {tableClass}
  {cells}
>
  {#snippet empty()}
    <CollectionEmpty variant="compact" description={emptyDescription} />
  {/snippet}
  {#snippet mobileHeader()}
    {#each fields.filter((field) => field !== "search") as field (field)}
      {@render filterControls(field, "mobile")}
    {/each}
  {/snippet}
  {#snippet card(item)}
    <MobileListCard>{@render cardContent(item)}</MobileListCard>
  {/snippet}
  {#snippet header()}
    <thead>
      <tr>
        {#each columns as [field, width] (field)}
          <th scope="col" style:width={width + "%"}>{@render filterControls(field, "desktop")}</th>
        {/each}
        <th scope="col" class="w-14 min-w-14"><span class="sr-only">{actionsLabel}</span></th>
      </tr>
    </thead>
  {/snippet}
</RecordCollection>
