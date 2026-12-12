<script lang="ts">
import {
  type CatalogNamed,
  catalogPrimaryName,
  catalogSecondaryName,
} from "@/features/catalog/lib/catalog-list-display";

let {
  item,
  locale,
}: { item: CatalogNamed | null | undefined; locale: string } = $props();
const secondary = $derived(catalogSecondaryName(item));
const primary = $derived(catalogPrimaryName(item) || secondary);
</script>

<span data-slot="entity-primary-name">{primary}</span>{#if locale === "en-us" && secondary && secondary !== primary}
  {" "}<span
    class="inline-block max-w-full align-baseline text-[0.85em] font-normal text-muted-foreground group-hover/item:text-foreground"
    data-slot="entity-secondary-name"
  >({secondary})</span>
{/if}
