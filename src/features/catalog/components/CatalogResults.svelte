<script lang="ts" generics="Row">
import type { Snippet } from "svelte";
import CollectionEmpty from "#lib/components/CollectionEmpty.svelte";
import ResponsiveCollection from "#lib/components/ResponsiveCollection.svelte";
import * as Item from "#lib/components/ui/item/index.js";

let {
  rows,
  testId,
  card,
  title,
  description,
  table,
}: {
  rows: Row[];
  testId?: string;
  card: Snippet<[Row]>;
  title: string;
  description: string;
  table: Snippet<[Snippet]>;
} = $props();
</script>

{#snippet empty()}
  <CollectionEmpty {title} {description} />
{/snippet}

<section class="grid min-w-0 gap-3">
  <ResponsiveCollection>
    {#snippet mobile()}
      {#if rows.length}
        <Item.Group rows role="list" data-testid={testId}>
          {#each rows as row}
            <div role="listitem" class="relative">
              {@render card(row)}
            </div>
          {/each}
        </Item.Group>
      {:else}
        {@render empty()}
      {/if}
    {/snippet}
    {#snippet desktop()}
      {@render table(empty)}
    {/snippet}
  </ResponsiveCollection>
</section>
