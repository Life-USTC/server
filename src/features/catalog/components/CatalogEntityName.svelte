<script lang="ts">
import {
  type CatalogNamed,
  catalogLocalizedDisplayName,
} from "@/features/catalog/lib/catalog-list-display";

let {
  item,
  locale,
}: { item: CatalogNamed | null | undefined; locale: string } = $props();
</script>

<span data-slot="entity-primary-name">{catalogLocalizedDisplayName(item, locale)}</span>
