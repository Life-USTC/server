<script lang="ts">
import { Button } from "#lib/components/ui/button/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";

export let copy: LayoutCopy["globalSearch"];
export let onPickExample: (query: string) => void = () => {};

</script>

<div class="flex flex-wrap gap-2" aria-label={copy.examplesLabel} role="group" data-search-empty-hints>
  {#each Object.entries(copy.examples) as [key, query] (key)}
    <Button size="sm" variant="secondary" onclick={() => onPickExample(query)}>
      {query}
    </Button>
  {/each}
</div>
